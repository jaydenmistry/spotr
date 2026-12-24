// The public demo: every visitor gets a workspace of their own, filled with
// sample cars, that deletes itself a day later. Server only.
import type { Prisma } from "@prisma/client";
import type { Member } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { DEMO_BUY_BOX, DEMO_CARS, demoListing, demoVin, type DemoCar } from "@/lib/demoCars";
import { buildNextActionDetail, buildNoteDetail, buildOfferDetail, buildOutcomeDetail, buildStageDetail, type OutcomeReasonCode } from "@/lib/followUp";
import type { Stage } from "@/lib/stages";
import { formatCurrency } from "@/lib/vehicleAnalytics";

const HOUR_MS = 60 * 60 * 1000;
export const DEMO_LIFETIME_MS = 24 * HOUR_MS;
/** Past this many, the oldest make room for new ones, so nobody can lock others out by taking every place. */
export const MAX_DEMOS = 1000;
/** Prisma allows 5 seconds by default, which a busy SQLite file could use up waiting its turn. */
const PATIENT = { maxWait: 10_000, timeout: 15_000 };

/** What happened to a car before the visitor arrived. Times are in hours, so the demo always looks current. */
interface Story {
  foundHoursAgo: number;
  stage?: Stage;
  watched?: boolean;
  assigned?: boolean;
  next?: { action: string; dueInHours: number };
  offer?: { amount: number; note: string; hoursAgo: number };
  note?: { text: string; hoursAgo: number };
  lost?: { reason: OutcomeReasonCode; note: string };
  /** Only shows up once the visitor pulls listings. */
  waiting?: boolean;
}

const STORIES: Record<string, Story> = {
  "PORSCHE-911": { foundHoursAgo: 5, watched: true, next: { action: "Call about service records", dueInHours: -2 } },
  "FERRARI-458": { foundHoursAgo: 76, stage: "Offer Made", assigned: true, offer: { amount: 204000, note: "Depends on inspection", hoursAgo: 20 }, next: { action: "Follow up on the offer", dueInHours: 3 } },
  "TOYOTA-TACOMA": { foundHoursAgo: 120, stage: "Contacted", next: { action: "Send offer range", dueInHours: 26 } },
  "CHEVROLET-CORVETTE": { foundHoursAgo: 27 },
  "MCLAREN-720S": { foundHoursAgo: 50, note: { text: "Ask about the front-lift service.", hoursAgo: 30 } },
  "FORD-F150": { foundHoursAgo: 2 },
  "JEEP-WRANGLER": { foundHoursAgo: 98, stage: "Appraisal", assigned: true, note: { text: "Aftermarket lift. Check the axle seals before we commit.", hoursAgo: 25 }, next: { action: "Inspection at the shop", dueInHours: 21 } },
  "SUBARU-STI": { foundHoursAgo: 31 },
  "MAZDA-MIATA": { foundHoursAgo: 260, stage: "Acquired", assigned: true, offer: { amount: 20500, note: "Accepted, title in hand", hoursAgo: 52 } },
  "MERCEDES-C63": { foundHoursAgo: 190, stage: "Lost", lost: { reason: "price_too_high", note: "Wouldn't go below $43,000" } },
  "TOYOTA-4RUNNER": { foundHoursAgo: 0, waiting: true },
  "BMW-M3": { foundHoursAgo: 0, waiting: true },
  "AUDI-RS5": { foundHoursAgo: 0, waiting: true },
};

/** The car's history as the app itself would have written it, oldest first. */
function historyOf(car: DemoCar, story: Story, now: Date, email: string): Prisma.ActivityCreateWithoutLeadInput[] {
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * HOUR_MS);
  const entries: (Omit<Prisma.ActivityCreateWithoutLeadInput, "createdAt"> & { hoursAgo: number })[] = [];
  const { foundHoursAgo, stage, next, offer, note, lost } = story;
  if (story.watched) entries.push({ hoursAgo: foundHoursAgo - 1, type: "watched", summary: "Added to watchlist" });
  if (story.assigned) entries.push({ hoursAgo: foundHoursAgo - 1, type: "assigned", summary: `Assigned to ${email}` });
  if (note) entries.push({ hoursAgo: note.hoursAgo, type: "note_added", summary: "Note added", detail: buildNoteDetail(note.text) });
  // An offer moves a deal to Offer Made just before it's logged, and to Acquired once it's accepted.
  if (stage && !lost) entries.push({ hoursAgo: (offer?.hoursAgo ?? 6) + (stage === "Acquired" ? -2 : 1), type: "stage_changed", summary: `Stage changed: New Leads → ${stage}`, detail: buildStageDetail("New Leads", stage) });
  if (offer) entries.push({ hoursAgo: offer.hoursAgo, type: "offer_recorded", summary: `Recorded offer of ${formatCurrency(offer.amount)}`, detail: buildOfferDetail(offer.amount, offer.note) });
  if (next) {
    const due = at(-next.dueInHours);
    entries.push({ hoursAgo: Math.max(4, -next.dueInHours + 2), type: "next_action_set", summary: `Next action set: "${next.action}"`, detail: buildNextActionDetail(next.action, due) });
  }
  if (lost) entries.push({ hoursAgo: 8, type: "marked_lost", summary: "Marked Lost — Price too high", detail: buildOutcomeDetail(lost.reason, lost.note) });
  return entries.map(({ hoursAgo, ...entry }) => ({ ...entry, actor: email, createdAt: at(hoursAgo) }));
}

function leadFor(car: DemoCar, now: Date, user: { id: string; email: string }, workspaceId: string): Prisma.LeadUncheckedCreateInput {
  const story = STORIES[car.key];
  return {
    ...demoListing(car),
    workspaceId,
    createdAt: new Date(now.getTime() - story.foundHoursAgo * HOUR_MS),
    stage: story.lost ? "Lost" : (story.stage ?? "New Leads"),
    watchedAt: story.watched ? now : null,
    assignedToId: story.assigned ? user.id : null,
    nextAction: story.next?.action ?? null,
    nextActionAt: story.next ? new Date(now.getTime() + story.next.dueInHours * HOUR_MS) : null,
    outcomeReason: story.lost?.reason ?? null,
    outcomeNote: story.lost?.note ?? null,
    activities: { create: historyOf(car, story, now, user.email) },
  };
}

/** Demos only: whatever else is asked for, this can't match a dealership's workspace. */
async function deleteDemos(which: Prisma.WorkspaceWhereInput) {
  const demos = { ...which, kind: "demo" };
  await prisma.$transaction([
    prisma.lead.deleteMany({ where: { workspace: demos } }),
    prisma.buyBox.deleteMany({ where: { workspace: demos } }),
    prisma.user.deleteMany({ where: { workspace: demos } }),
    prisma.workspace.deleteMany({ where: demos }),
  ]);
}

export function deleteExpiredDemos(now = new Date()) {
  return deleteDemos({ expiresAt: { lt: now } });
}

async function makeRoom(now: Date, max: number) {
  await deleteExpiredDemos(now);
  const extra = (await prisma.workspace.count({ where: { kind: "demo" } })) - (max - 1);
  if (extra <= 0) return;
  const oldest = await prisma.workspace.findMany({ where: { kind: "demo" }, orderBy: { createdAt: "asc" }, take: extra, select: { id: true } });
  await deleteDemos({ id: { in: oldest.map(({ id }) => id) } });
}

/** A new visitor's workspace and the account that opens it. */
export async function createDemo(now = new Date(), max = MAX_DEMOS) {
  // Tidying up is no reason to turn a visitor away.
  await makeRoom(now, max).catch((error) => console.error("Clearing old demos failed:", error));

  return prisma.$transaction(async (tx) => {
    const { id: workspaceId } = await tx.workspace.create({ data: { kind: "demo", createdAt: now, expiresAt: new Date(now.getTime() + DEMO_LIFETIME_MS) } });
    const user = await tx.user.create({
      // "!" isn't a password hash, so nobody can sign in to this account with one.
      data: { workspaceId, email: `visitor-${workspaceId.slice(-8)}@demo.invalid`, password: "!", role: "member" },
    });
    await tx.buyBox.create({
      data: { ...DEMO_BUY_BOX, id: workspaceId, makeRules: JSON.stringify(DEMO_BUY_BOX.makeRules), excludedKeywords: JSON.stringify(DEMO_BUY_BOX.excludedKeywords) },
    });
    for (const car of DEMO_CARS.filter(({ key }) => !STORIES[key].waiting)) {
      await tx.lead.create({ data: leadFor(car, now, user, workspaceId) });
    }
    return user;
  }, PATIENT);
}

/** What "Pull listings" does in a demo: the rest of the sample cars arrive. Nothing leaves the server. */
export async function pullDemoCars({ db, workspaceId, id, email }: Member, now = new Date()) {
  // One transaction, so a double click can't bring the same cars twice.
  return db.$transaction(async (tx) => {
    const have = new Set((await tx.lead.findMany({ select: { vin: true } })).map(({ vin }) => vin));
    const arriving = DEMO_CARS.filter((car) => !have.has(demoVin(car)));
    for (const car of arriving) await tx.lead.create({ data: leadFor(car, now, { id, email }, workspaceId) });
    return arriving.length;
  }, PATIENT);
}
