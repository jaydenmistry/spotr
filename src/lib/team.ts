// The people in a workspace: who's in it, who's invited, and what its admins
// can change. Server only.
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import type { Member } from "@/lib/auth";
import { PATIENT, prisma } from "@/lib/db/prisma";
import { workspaceDb, type WorkspaceDb } from "@/lib/db/workspaceDb";
import { listingFilter } from "@/lib/leadFilters";
import { INVITE_DAYS, newPasswordError, type InviteDetails } from "@/lib/invite";
import { isAdmin, toRole, type Role } from "@/lib/roles";
import { TERMINAL_STAGES } from "@/lib/stages";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_INVITES = 50;
const PASSWORD_ROUNDS = 12;

// Never the password hash, or a token's.
const PERSON = { id: true, email: true, role: true, operator: true } satisfies Prisma.UserSelect;
const INVITE = { id: true, email: true, role: true, invitedBy: true, expiresAt: true } satisfies Prisma.InviteSelect;
type PersonRow = Prisma.UserGetPayload<{ select: typeof PERSON }>;

/** Something the person asking can understand or fix, with the status to answer with. */
export class TeamError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409
  ) {
    super(message);
  }
}

/** What a route answers when one of these fails. Anything unexpected is logged, and stays vague for the visitor. */
export function teamErrorResponse(error: unknown, doing: string) {
  if (error instanceof TeamError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(`Error ${doing}:`, error);
  return NextResponse.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
}

/** Everyone sees who's on the team and how many open cars each person has. Only admins see who's been invited. */
export async function loadTeam(member: Member, now = new Date()) {
  const { db, id } = member;
  const open: Prisma.LeadWhereInput = { AND: [listingFilter(member), { passedAt: null, stage: { notIn: TERMINAL_STAGES } }] };
  const rows = await db.user.findMany({ select: { ...PERSON, _count: { select: { assignedLeads: { where: open } } } }, orderBy: { email: "asc" } });
  const people = rows.map((row) => ({
    id: row.id,
    email: row.email,
    role: toRole(row.role),
    openCars: row._count.assignedLeads,
    you: row.id === id,
    /** Runs Spotr, so nobody can change it from here. */
    locked: row.operator,
  }));
  const canManage = people.some(({ you, role }) => you && isAdmin(role));
  const waiting = canManage ? await db.invite.findMany({ where: { expiresAt: { gt: now } }, select: INVITE, orderBy: { createdAt: "desc" } }) : [];
  return { canManage, people, invites: waiting.map((invite) => ({ ...invite, role: toRole(invite.role), expiresAt: invite.expiresAt.toISOString() })) };
}

/** The same shape on both sides of the API. */
export type Team = Awaited<ReturnType<typeof loadTeam>>;

type Tx = Pick<WorkspaceDb, "user" | "invite" | "lead" | "activity">;

/**
 * Makes a change as long as `admin` still is one. That check is a write, so it
 * takes the database's write lock and nothing else can get in between: someone
 * being removed can't slip in one last invite, and two admins removing each
 * other can't both get through and leave nobody in charge.
 */
function asAdmin<T>({ db, id }: Member, change: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id, role: "admin" }, data: { role: "admin" } });
    if (count === 0) throw new TeamError("Only an admin can do that.", 403);
    return change(tx);
  }, PATIENT);
}

/** A fast hash is enough here: unlike a password, a token is random and far too long to guess. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Returns the token once. After this only its hash exists, so a lost link means making a new one. */
export function createInvite(admin: Member, email: string, role: Role, now = new Date()): Promise<string> {
  return asAdmin(admin, async (tx) => {
    const { workspaceId } = admin;
    // An address with an account at another dealership gets the same answer as a new one. Only using the link shows the difference.
    if (await tx.user.findFirst({ where: { email }, select: { id: true } })) throw new TeamError(`${email} is already on your team.`, 409);
    if ((await tx.invite.count({ where: { email: { not: email }, expiresAt: { gt: now } } })) >= MAX_PENDING_INVITES) {
      throw new TeamError("You have a lot of invites waiting. Cancel some before sending more.", 409);
    }
    const token = randomBytes(32).toString("base64url");
    const fields = { role, invitedBy: admin.email, tokenHash: hashToken(token), createdAt: now, expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY_MS) };
    await tx.invite.upsert({ where: { workspaceId_email: { workspaceId, email } }, create: { workspaceId, email, ...fields }, update: fields });
    return token;
  });
}

export function cancelInvite(admin: Member, id: string) {
  return asAdmin(admin, async (tx) => {
    const { count } = await tx.invite.deleteMany({ where: { id } });
    if (count === 0) throw new TeamError("That invite is gone. They may have just joined.", 404);
  });
}

/** The one lookup that can't be limited to a workspace: whoever holds the link isn't signed in to one yet. */
function findInvite(token: string, now: Date) {
  return prisma.invite.findUnique({ where: { tokenHash: hashToken(token), expiresAt: { gt: now } } });
}

const dead = () => new TeamError("This invite doesn't work anymore. It may have expired, or been used, cancelled or replaced.", 404);

export async function openInvite(token: string, now = new Date()): Promise<InviteDetails> {
  const invite = await findInvite(token, now);
  if (!invite) throw dead();
  return { email: invite.email, role: toRole(invite.role), invitedBy: invite.invitedBy };
}

/** Turns an invite into an account. The email and role come from the invite, never from whoever opened it. */
export async function acceptInvite(token: string, password: string, now = new Date()) {
  const invite = await findInvite(token, now);
  if (!invite) throw dead();
  const { id, email, role, tokenHash, workspaceId } = invite;
  const problem = newPasswordError(password, email);
  if (problem) throw new TeamError(problem, 400);
  const hash = await bcrypt.hash(password, PASSWORD_ROUNDS);
  const db = workspaceDb(workspaceId);
  try {
    // Deleting it comes first and fails if it's gone, so a link opened twice at once, or cancelled meanwhile, makes one account at most.
    await db.$transaction([db.invite.delete({ where: { id, tokenHash } }), db.user.create({ data: { workspaceId, email, password: hash, role } })]);
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
    if (code === "P2025") throw dead();
    if (code === "P2002") throw new TeamError(`${email} already has a Spotr account. Sign in with it, or ask for an invite to a different address.`, 409);
    throw error;
  }
  return { email };
}

/** A change to someone else's account. */
async function manage<T>(admin: Member, id: string, change: (tx: Tx, person: PersonRow) => Promise<T>): Promise<T> {
  if (id === admin.id) throw new TeamError("You can't change your own account here. Ask another admin.", 409);
  return asAdmin(admin, async (tx) => {
    const person = await tx.user.findUnique({ where: { id }, select: PERSON });
    if (!person) throw new TeamError("They're not on your team anymore.", 404);
    if (person.operator) throw new TeamError("That account runs Spotr, so it can't be changed here.", 403);
    return change(tx, person);
  });
}

/** Links someone made stop working once they can't invite people, or they could let themselves back in. */
const cancelInvitesBy = (tx: Tx, { email }: PersonRow) => tx.invite.deleteMany({ where: { invitedBy: email } });

export function changeRole(admin: Member, id: string, role: Role) {
  return manage(admin, id, async (tx, person) => {
    if (!isAdmin(role)) await cancelInvitesBy(tx, person);
    await tx.user.update({ where: { id }, data: { role } });
  });
}

/** Deletes the account, which signs them out on their next click. Their cars go back to unassigned, and the history stays. */
export function removePerson(admin: Member, id: string) {
  return manage(admin, id, async (tx, person) => {
    await cancelInvitesBy(tx, person);
    const theirs = { assignedToId: id };
    const working = await tx.lead.findMany({ where: theirs, select: { id: true } });
    await tx.lead.updateMany({ where: theirs, data: { assignedToId: null } });
    for (const lead of working) {
      await tx.activity.create({ data: { leadId: lead.id, type: "unassigned", summary: `Unassigned ${person.email}, who left the team`, actor: admin.email } });
    }
    await tx.user.delete({ where: { id } });
    return { unassigned: working.length };
  });
}

/** The privacy policy says an unused invite doesn't stay. */
export function deleteExpiredInvites(now = new Date()) {
  return prisma.invite.deleteMany({ where: { expiresAt: { lte: now } } });
}
