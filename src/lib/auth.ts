import { NextResponse } from "next/server";
import { getServerSession, type AuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { workspaceDb, type WorkspaceDb } from "@/lib/db/workspaceDb";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { createDemo } from "@/lib/demo";
import { DEMO_FAILED, TOO_MANY_ATTEMPTS, TOO_MANY_DEMOS } from "@/lib/login";
import { isAdmin, toRole } from "@/lib/roles";

const LOGIN_ATTEMPTS_PER_WINDOW = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;
const DEMOS_PER_HOUR = 5;
const ALL_DEMOS_PER_HOUR = 300;
/** Room to try everything, and a lid on how much a bot can write. */
const DEMO_WRITES_PER_DAY = 400;
/** Room to bring in a whole desk. Each admin has their own, so one of them can't use up what the others need to stop them. */
const TEAM_CHANGES_PER_HOUR = 60;
const HOUR_MS = 60 * 60 * 1000;

// Checked when the email doesn't exist, so the response takes as long as it
// does for a real account and the timing doesn't reveal which emails have one.
const NO_ACCOUNT_HASH = bcrypt.hashSync("no account", 10);

/** What the jwt callback throws when a session is over, rather than one it couldn't check. */
class SessionOver extends Error {}

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const ip = clientIp(req?.headers ?? {});
        if (!rateLimit(`login:${ip}`, LOGIN_ATTEMPTS_PER_WINDOW, LOGIN_WINDOW_MS)) {
          throw new Error(TOO_MANY_ATTEMPTS);
        }

        const user = await prisma.user.findUnique({
          where: {
            email: credentials.email.toLowerCase().trim(),
          },
        });

        const passwordValid = await bcrypt.compare(credentials.password, user?.password ?? NO_ACCOUNT_HASH);
        if (!user || !passwordValid) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          role: toRole(user.role),
          operator: user.operator,
          sessionVersion: user.sessionVersion,
          workspaceId: user.workspaceId,
        };
      },
    }),
    // "Try the demo": no credentials, just a fresh workspace of sample cars.
    CredentialsProvider({
      id: "demo",
      name: "Demo",
      credentials: {},
      async authorize(_credentials, req) {
        const ip = clientIp(req?.headers ?? {});
        if (!rateLimit(`demo:${ip}`, DEMOS_PER_HOUR, HOUR_MS) || !rateLimit("demo:all", ALL_DEMOS_PER_HOUR, HOUR_MS)) {
          throw new Error(TOO_MANY_DEMOS);
        }
        try {
          const { id, email, sessionVersion, workspaceId } = await createDemo();
          return { id, email, role: "member", sessionVersion, workspaceId };
        } catch (error) {
          // NextAuth sends the message to the browser, and a database error's says too much.
          console.error("Starting a demo failed:", error);
          throw new Error(DEMO_FAILED);
        }
      },
    }),
  ],
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    // Idle timeout: the cookie is re-issued on activity, so active users stay in.
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.operator = user.operator;
        token.sessionVersion = user.sessionVersion;
        token.workspaceId = user.workspaceId;
        return token;
      }
      // Every session check re-reads the account, so a password change, a
      // seed lockout (both bump sessionVersion), a deletion or a role change
      // takes effect on the next request. Throwing makes NextAuth clear the
      // cookie and treat the request as signed out, even if it was the lookup
      // that failed (see checkSession). Tokens from before sessionVersion
      // existed carry none and are revoked too.
      const row = token.sub
        ? await prisma.user.findUnique({
            where: { id: token.sub },
            select: { role: true, operator: true, sessionVersion: true, workspaceId: true, workspace: { select: { kind: true, expiresAt: true } } },
          })
        : null;
      const over = row?.workspace.expiresAt && row.workspace.expiresAt <= new Date();
      if (!row || over || row.sessionVersion !== token.sessionVersion) {
        throw new SessionOver("Session revoked");
      }
      token.role = toRole(row.role);
      token.operator = row.operator;
      token.workspaceId = row.workspaceId;
      token.demo = row.workspace.kind === "demo";
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub;
        session.user.role = token.role;
        session.user.operator = token.operator;
        session.user.workspaceId = token.workspaceId;
        session.user.sessionVersion = token.sessionVersion;
        session.user.demo = token.demo;
      }
      return session;
    },
  },
} satisfies AuthOptions;

/**
 * Runs something in NextAuth that checks a session, and says whether the check
 * itself failed. To NextAuth that's the same as being signed out, but a busy
 * database is no reason to send someone back to the login page.
 */
export async function checkSession<T>(run: (options: AuthOptions) => Promise<T>): Promise<{ result: T; failed: boolean }> {
  let failed = false;
  const jwt: typeof authOptions.callbacks.jwt = async (params) => {
    try {
      return await authOptions.callbacks.jwt(params);
    } catch (error) {
      failed = !(error instanceof SessionOver);
      throw error;
    }
  };
  const result = await run({ ...authOptions, callbacks: { ...authOptions.callbacks, jwt } });
  return { result, failed };
}

/** Not a 401, which would say they're signed out. */
export const sessionCheckFailed = () => NextResponse.json({ error: "Spotr couldn't check your account just now. Try again in a moment." }, { status: 503 });

export interface Member {
  id: string;
  email: string;
  workspaceId: string;
  /** Falls behind the database's once their password changes, which ends this session (see asAdmin() in src/lib/team.ts). */
  sessionVersion: number;
  /** A visitor trying the public demo: sample cars only. */
  demo: boolean;
  /** Reaches this member's workspace and nothing else. */
  db: WorkspaceDb;
}

/** Gate for everything a workspace owns. Routes use the `db` it returns, not the plain client. */
export async function requireMember(): Promise<Member | { response: NextResponse }> {
  const { result: session, failed } = await checkSession((options) => getServerSession(options));
  if (failed) return { response: sessionCheckFailed() };
  const user = session?.user;
  if (!user?.id || !user.email || !user.workspaceId) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const { id, email, workspaceId, sessionVersion = -1 } = user;
  return { id, email, workspaceId, sessionVersion, demo: user.demo === true, db: workspaceDb(workspaceId) };
}

/** requireMember() for routes that change something, with a daily lid on what one demo can write. */
export async function requireWriter(): Promise<Member | { response: NextResponse }> {
  const member = await requireMember();
  if ("response" in member || !member.demo || rateLimit(`demo-writes:${member.workspaceId}`, DEMO_WRITES_PER_DAY, 24 * HOUR_MS)) return member;
  return { response: NextResponse.json({ error: "That's all the changes one demo can hold. Start a new one to keep going." }, { status: 429 }) };
}

/** Whether someone is an admin right now, according to the database rather than their session. */
export async function isAdminNow(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  return isAdmin(user?.role);
}

/**
 * Gate for changing a workspace's own people. Re-checks the role in the
 * database rather than trusting the session's copy, and limits how much one
 * person can change in an hour.
 */
export async function requireAdmin(): Promise<Member | { response: NextResponse }> {
  const member = await requireMember();
  if ("response" in member) return member;
  if (!(await isAdminNow(member.id))) {
    return { response: NextResponse.json({ error: "Only an admin can do that." }, { status: 403 }) };
  }
  if (rateLimit(`team-changes:${member.id}`, TEAM_CHANGES_PER_HOUR, HOUR_MS)) return member;
  return { response: NextResponse.json({ error: "That's a lot of changes for one hour. Try again a bit later." }, { status: 429 }) };
}

/**
 * Gate for running Spotr itself, like reading prospects' access requests. Being
 * an admin isn't enough: every dealership has admins of its own.
 */
export async function requireOperator(): Promise<Member | { response: NextResponse }> {
  const member = await requireMember();
  if ("response" in member) return member;
  const user = await prisma.user.findUnique({ where: { id: member.id }, select: { operator: true } });
  if (user?.operator) return member;
  return { response: NextResponse.json({ error: "Only the people who run Spotr can do that." }, { status: 403 }) };
}
