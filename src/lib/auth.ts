import { NextResponse } from "next/server";
import { getServerSession, type AuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { workspaceDb, type WorkspaceDb } from "@/lib/db/workspaceDb";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { createDemo } from "@/lib/demo";
import { DEMO_FAILED, TOO_MANY_ATTEMPTS, TOO_MANY_DEMOS } from "@/lib/login";
import { isAdmin, isRole } from "@/lib/roles";

const LOGIN_ATTEMPTS_PER_WINDOW = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;
const DEMOS_PER_HOUR = 5;
const ALL_DEMOS_PER_HOUR = 300;
/** Room to try everything, and a lid on how much a bot can write. */
const DEMO_WRITES_PER_DAY = 400;
const HOUR_MS = 60 * 60 * 1000;

// Checked when the email doesn't exist, so the response takes as long as it
// does for a real account and the timing doesn't reveal which emails have one.
const NO_ACCOUNT_HASH = bcrypt.hashSync("no account", 10);

export const authOptions: AuthOptions = {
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
          role: isRole(user.role) ? user.role : "member",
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
        token.sessionVersion = user.sessionVersion;
        token.workspaceId = user.workspaceId;
        return token;
      }
      // Every session check re-reads the account, so a password change, a
      // seed lockout (both bump sessionVersion), a deletion or a role change
      // takes effect on the next request. Throwing makes NextAuth clear the
      // cookie and treat the request as signed out. Tokens from before
      // sessionVersion existed carry none and are revoked too.
      const row = token.sub
        ? await prisma.user.findUnique({
            where: { id: token.sub },
            select: { role: true, sessionVersion: true, workspaceId: true, workspace: { select: { kind: true, expiresAt: true } } },
          })
        : null;
      const over = row?.workspace.expiresAt && row.workspace.expiresAt <= new Date();
      if (!row || over || row.sessionVersion !== token.sessionVersion) {
        throw new Error("Session revoked");
      }
      token.role = isRole(row.role) ? row.role : "member";
      token.workspaceId = row.workspaceId;
      token.demo = row.workspace.kind === "demo";
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub;
        session.user.role = token.role;
        session.user.workspaceId = token.workspaceId;
        session.user.demo = token.demo;
      }
      return session;
    },
  },
};

export interface Member {
  id: string;
  email: string;
  workspaceId: string;
  /** A visitor trying the public demo: sample cars only. */
  demo: boolean;
  /** Reaches this member's workspace and nothing else. */
  db: WorkspaceDb;
}

/** Gate for everything a workspace owns. Routes use the `db` it returns, not the plain client. */
export async function requireMember(): Promise<Member | { response: NextResponse }> {
  const user = (await getServerSession(authOptions))?.user;
  if (!user?.id || !user.email || !user.workspaceId) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { id: user.id, email: user.email, workspaceId: user.workspaceId, demo: user.demo === true, db: workspaceDb(user.workspaceId) };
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
 * Gate for admin-only routes. Re-checks the role in the database rather than
 * trusting the session's copy.
 */
export async function requireAdmin(): Promise<{ email: string } | { response: NextResponse }> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const user = await prisma.user.findUnique({ where: { email }, select: { role: true } });
  if (!isAdmin(user?.role)) {
    return { response: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  }
  return { email };
}
