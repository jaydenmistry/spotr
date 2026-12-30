// The people in a workspace: who's in it, who's invited, and what its admins
// can change, including the one-time links that let someone in. Server only.
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import type { Member } from "@/lib/auth";
import { PATIENT, prisma } from "@/lib/db/prisma";
import { workspaceDb, type WorkspaceDb } from "@/lib/db/workspaceDb";
import { listingFilter } from "@/lib/leadFilters";
import { INVITE_DAYS, newPasswordError, RESET_HOURS, type InviteDetails, type ResetDetails } from "@/lib/oneTimeLink";
import { isAdmin, toRole, type Role } from "@/lib/roles";
import { TERMINAL_STAGES } from "@/lib/stages";
import { TEAM_HISTORY_DAYS, type TeamEventType, type TeamHistoryPage } from "@/lib/teamHistory";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const later = (now: Date, ms: number) => new Date(now.getTime() + ms);
const MAX_PENDING_INVITES = 50;
const PASSWORD_ROUNDS = 12;
/** What the Team page opens with, and how many more each "Show older" brings. */
const HISTORY_FIRST = 8;
const HISTORY_MORE = 50;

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

/**
 * Everyone sees who's on the team and how many open cars each person has. Only
 * admins see who's been invited and the team's whole history. Everyone else
 * sees the part about themselves, so nobody's password is reset behind their back.
 */
export async function loadTeam(member: Member, now = new Date()) {
  const { db, id } = member;
  const open: Prisma.LeadWhereInput = { AND: [listingFilter(member), { passedAt: null, stage: { notIn: TERMINAL_STAGES } }] };
  const rows = await db.user.findMany({
    select: { ...PERSON, _count: { select: { assignedLeads: { where: open } } }, passwordReset: { select: { madeBy: true, expiresAt: true } } },
    orderBy: { email: "asc" },
  });
  const canManage = rows.some((row) => row.id === id && isAdmin(row.role));
  const people = rows.map(({ passwordReset: reset, ...row }) => ({
    id: row.id,
    email: row.email,
    role: toRole(row.role),
    openCars: row._count.assignedLeads,
    you: row.id === id,
    /** Runs Spotr, so nobody can change it from here. */
    locked: row.operator,
    /** The one waiting to be used. */
    resetLink: canManage && reset && reset.expiresAt > now ? { madeBy: reset.madeBy, expiresAt: reset.expiresAt.toISOString() } : null,
  }));
  const [waiting, history] = await Promise.all([
    canManage ? db.invite.findMany({ where: { expiresAt: { gt: now } }, select: INVITE, orderBy: { createdAt: "desc" } }) : [],
    loadHistory(member, canManage, HISTORY_FIRST),
  ]);
  return {
    canManage,
    people,
    invites: waiting.map((invite) => ({ ...invite, role: toRole(invite.role), expiresAt: invite.expiresAt.toISOString() })),
    history,
  };
}

/**
 * Part of the team's history, starting after the entry `before`. It can be read
 * all the way back, so nobody can hide an entry by piling others on top of it.
 */
export async function loadHistory({ db, email }: Member, canManage: boolean, take = HISTORY_MORE, before?: string): Promise<TeamHistoryPage> {
  const events = await db.teamEvent.findMany({
    where: canManage ? {} : { person: email },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });
  return {
    entries: events.slice(0, take).map(({ id, type, actor, person, role, createdAt }) => ({ id, type: type as TeamEventType, actor, person, role: toRole(role), at: createdAt.toISOString() })),
    more: events.length > take,
  };
}

/** The same shape on both sides of the API. */
export type Team = Awaited<ReturnType<typeof loadTeam>>;

type Tx = Pick<WorkspaceDb, "user" | "passwordReset" | "teamEvent" | "invite" | "lead" | "activity">;

/**
 * Makes a change as long as `admin` still is one, and still signed in with
 * their current password. That check is a write, so it takes the database's
 * write lock and nothing else can get in between: someone being removed, or
 * locked out by a reset, can't slip in one last invite, and two admins removing
 * each other can't both get through and leave nobody in charge.
 */
function asAdmin<T>({ db, id, sessionVersion }: Member, change: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id, sessionVersion, role: "admin" }, data: { role: "admin" } });
    if (count === 0) throw new TeamError("Only an admin can do that.", 403);
    return change(tx);
  }, PATIENT);
}

/** Adds to the team's history, always in the same transaction as the change. Nothing in the app edits an entry, or removes one before its time is up. */
const record = (tx: Pick<Tx, "teamEvent">, event: { workspaceId: string; type: TeamEventType; actor: string; person: string; role?: string }) => tx.teamEvent.create({ data: event });

/** A fast hash is enough here: unlike a password, a token is random and far too long to guess. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Whoever makes a link sees its token once. After that only the hash exists, so a lost link means making a new one. */
function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

const dead = (what: "invite" | "link") => new TeamError(`This ${what} doesn't work anymore. It may have expired, or been used, cancelled or replaced.`, 404);

// ── Invites ──────────────────────────────────────────────────

export function createInvite(admin: Member, email: string, role: Role, now = new Date()) {
  return asAdmin(admin, async (tx) => {
    const { workspaceId } = admin;
    // An address with an account at another dealership gets the same answer as a new one. Only using the link shows the difference.
    if (await tx.user.findFirst({ where: { email }, select: { id: true } })) throw new TeamError(`${email} is already on your team.`, 409);
    if ((await tx.invite.count({ where: { email: { not: email }, expiresAt: { gt: now } } })) >= MAX_PENDING_INVITES) {
      throw new TeamError("You have a lot of invites waiting. Cancel some before sending more.", 409);
    }
    const { token, tokenHash } = newToken();
    const where = { workspaceId_email: { workspaceId, email } };
    const replaced = (await tx.invite.findUnique({ where, select: { id: true } })) !== null;
    const fields = { role, invitedBy: admin.email, tokenHash, createdAt: now, expiresAt: later(now, INVITE_DAYS * DAY_MS) };
    await tx.invite.upsert({ where, create: { workspaceId, email, ...fields }, update: fields });
    return { email, token, replaced };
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

export async function openInvite(token: string, now = new Date()): Promise<InviteDetails> {
  const invite = await findInvite(token, now);
  if (!invite) throw dead("invite");
  return { email: invite.email, role: toRole(invite.role), invitedBy: invite.invitedBy };
}

/** Turns an invite into an account. The email and role come from the invite, never from whoever opened it. */
export async function acceptInvite(token: string, password: string, now = new Date()) {
  const invite = await findInvite(token, now);
  if (!invite) throw dead("invite");
  const { id, email, role, tokenHash, workspaceId, invitedBy } = invite;
  const problem = newPasswordError(password, email);
  if (problem) throw new TeamError(problem, 400);
  const hash = await bcrypt.hash(password, PASSWORD_ROUNDS);
  const db = workspaceDb(workspaceId);
  try {
    // Deleting it comes first and fails if it's gone, so a link opened twice at once, or cancelled meanwhile, makes one account at most.
    await db.$transaction([
      db.invite.delete({ where: { id, tokenHash } }),
      db.user.create({ data: { workspaceId, email, password: hash, role } }),
      record(db, { workspaceId, type: "joined", actor: invitedBy, person: email, role }),
    ]);
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
    if (code === "P2025") throw dead("invite");
    if (code === "P2002") throw new TeamError(`${email} already has a Spotr account. Sign in with it, or ask for an invite to a different address.`, 409);
    throw error;
  }
  return { email };
}

// ── People ───────────────────────────────────────────────────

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

/** Links someone made stop working once they can't make them anymore, or once someone else may have been using their account. */
async function cancelLinksBy(tx: Tx, { email }: { email: string }) {
  await tx.invite.deleteMany({ where: { invitedBy: email } });
  await tx.passwordReset.deleteMany({ where: { madeBy: email } });
}

export function changeRole(admin: Member, id: string, role: Role) {
  return manage(admin, id, async (tx, person) => {
    if (person.role === role) return;
    if (!isAdmin(role)) await cancelLinksBy(tx, person);
    await tx.user.update({ where: { id }, data: { role } });
    await record(tx, { workspaceId: admin.workspaceId, type: "role_changed", actor: admin.email, person: person.email, role });
  });
}

/** Deletes the account, which signs them out on their next click. Their cars go back to unassigned, and the history stays. */
export function removePerson(admin: Member, id: string) {
  return manage(admin, id, async (tx, person) => {
    await cancelLinksBy(tx, person);
    const theirs = { assignedToId: id };
    const working = await tx.lead.findMany({ where: theirs, select: { id: true } });
    await tx.lead.updateMany({ where: theirs, data: { assignedToId: null } });
    for (const lead of working) {
      await tx.activity.create({ data: { leadId: lead.id, type: "unassigned", summary: `Unassigned ${person.email}, who left the team`, actor: admin.email } });
    }
    await tx.user.delete({ where: { id } });
    await record(tx, { workspaceId: admin.workspaceId, type: "removed", actor: admin.email, person: person.email });
    return { unassigned: working.length };
  });
}

// ── Password resets ──────────────────────────────────────────

/** Lets a teammate set a new password. Their old one works until they use the link, so making one by mistake does nothing. */
export function createReset(admin: Member, id: string, now = new Date()) {
  return manage(admin, id, async (tx, { email }) => {
    const { count } = await tx.passwordReset.deleteMany({ where: { userId: id } });
    const { token, tokenHash } = newToken();
    await tx.passwordReset.create({ data: { userId: id, tokenHash, madeBy: admin.email, createdAt: now, expiresAt: later(now, RESET_HOURS * HOUR_MS) } });
    return { email, token, replaced: count > 0 };
  });
}

export function cancelReset(admin: Member, id: string) {
  return manage(admin, id, async (tx) => {
    const { count } = await tx.passwordReset.deleteMany({ where: { userId: id } });
    if (count === 0) throw new TeamError("That link is gone. They may have just used it.", 404);
  });
}

/** Like an invite's, this lookup is for someone who isn't signed in. The account that runs Spotr can't be opened this way at all. */
function findReset(token: string, now: Date) {
  return prisma.passwordReset.findUnique({
    where: { tokenHash: hashToken(token), expiresAt: { gt: now }, user: { operator: false } },
    select: { id: true, madeBy: true, user: { select: { id: true, email: true, workspaceId: true } } },
  });
}

export async function openReset(token: string, now = new Date()): Promise<ResetDetails> {
  const reset = await findReset(token, now);
  if (!reset) throw dead("link");
  const { email, workspaceId } = reset.user;
  const db = workspaceDb(workspaceId);
  const [invites, resets] = await Promise.all([
    db.invite.count({ where: { invitedBy: email, expiresAt: { gt: now } } }),
    db.passwordReset.count({ where: { madeBy: email, expiresAt: { gt: now } } }),
  ]);
  return { email, madeBy: reset.madeBy, linksMade: invites + resets };
}

export async function acceptReset(token: string, password: string, now = new Date()) {
  const reset = await findReset(token, now);
  if (!reset) throw dead("link");
  const { id, madeBy, user } = reset;
  const problem = newPasswordError(password, user.email);
  if (problem) throw new TeamError(problem, 400);
  const hash = await bcrypt.hash(password, PASSWORD_ROUNDS);
  await workspaceDb(user.workspaceId).$transaction(async (tx) => {
    // Only one use gets to delete it, so a link used twice at once, or cancelled meanwhile, changes the password once at most.
    const { count } = await tx.passwordReset.deleteMany({ where: { id } });
    if (count === 0) throw dead("link");
    // The new sessionVersion signs out everyone who got in with the old password.
    await tx.user.update({ where: { id: user.id }, data: { password: hash, sessionVersion: { increment: 1 } } });
    await cancelLinksBy(tx, user);
    await record(tx, { workspaceId: user.workspaceId, type: "password_reset", actor: madeBy, person: user.email });
  }, PATIENT);
  return { email: user.email };
}

/** The privacy policy says how long these stay. */
export function deleteOldTeamRecords(now = new Date()) {
  return prisma.$transaction([
    prisma.invite.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.passwordReset.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.teamEvent.deleteMany({ where: { createdAt: { lte: later(now, -TEAM_HISTORY_DAYS * DAY_MS) } } }),
  ]);
}
