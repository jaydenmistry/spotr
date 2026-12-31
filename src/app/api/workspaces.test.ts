// Two dealerships in one real database, through the real routes. Mocks would
// only prove that a filter was written; this proves that it works.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const database = await vi.hoisted(async () => {
  process.env.GEMINI_API_KEY = "test-key";
  return (await import("@/test/database")).createTestDatabase();
});

const getServerSession = vi.fn();
vi.mock("next-auth", () => ({ getServerSession: () => getServerSession() }));
vi.mock("@/lib/rateLimit", () => ({ rateLimit: () => true, clientIp: () => "test-ip" }));

import { prisma } from "@/lib/db/prisma";
import { workspaceDb } from "@/lib/db/workspaceDb";
import * as activity from "./leads/activity/route";
import * as action from "./leads/action/route";
import * as buybox from "./buybox/route";
import * as chat from "./chat/route";
import * as feed from "./leads/feed/route";
import * as followup from "./leads/followup/route";
import * as leads from "./leads/route";

const signInAs = (name: string) =>
  getServerSession.mockResolvedValue({ user: { id: `user-${name}`, email: `${name}@example.com`, workspaceId: name } });

const send = (method: string, body: unknown) =>
  new Request("http://test/api", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const car = (workspaceId: string) => ({
  id: `lead-${workspaceId}`,
  workspaceId,
  vin: "1HGCM82633A004352",
  year: 2020,
  make: "Honda",
  model: "Accord",
  price: 24000,
  miles: 30000,
  vdp_url: "https://dealer.example/1",
  photo_url: "https://dealer.example/1.jpg",
});

beforeAll(async () => {
  for (const name of ["north", "south"]) {
    await prisma.workspace.create({ data: { id: name } });
    await prisma.user.create({ data: { id: `user-${name}`, email: `${name}@example.com`, password: "!", workspaceId: name } });
    await prisma.lead.create({ data: car(name) });
    await prisma.activity.create({ data: { leadId: `lead-${name}`, type: "note_added", summary: `Note from ${name}` } });
    await prisma.message.create({ data: { leadId: `lead-${name}`, role: "user", content: `Message from ${name}` } });
  }
});

afterAll(async () => {
  await prisma.$disconnect();
  database.remove();
});

describe("someone else's lead", () => {
  const theirs = "lead-north";
  const attempts: [string, () => Promise<Response>][] = [
    ["move its stage", () => leads.PATCH(send("PATCH", { leadId: theirs, stage: "Contacted" }))],
    ["watch it", () => action.POST(send("POST", { leadId: theirs, action: "watch" }))],
    ["pass on it", () => action.POST(send("POST", { leadId: theirs, action: "pass", reason: "price_too_high" }))],
    ["assign it", () => action.POST(send("POST", { leadId: theirs, action: "assign" }))],
    ["schedule a follow-up", () => followup.POST(send("POST", { leadId: theirs, op: "set-next-action", nextAction: "Call", dueAt: "2027-01-01T10:00:00Z" }))],
    ["record an offer", () => followup.POST(send("POST", { leadId: theirs, op: "record-offer", amountUsd: 20000 }))],
    ["add a note", () => followup.POST(send("POST", { leadId: theirs, op: "add-note", note: "hello" }))],
    ["read its history", () => activity.GET(new Request(`http://test/api?leadId=${theirs}`))],
    ["read its chat", () => chat.GET(new Request(`http://test/api?leadId=${theirs}`))],
    ["send it a chat message", () => chat.POST(send("POST", { leadId: theirs, message: "hi" }))],
  ];

  it.each(attempts)("can't %s", async (_name, attempt) => {
    signInAs("south");
    const before = await prisma.lead.findUnique({ where: { id: theirs }, include: { activities: true, messages: true } });
    expect((await attempt()).status).toBe(404);
    expect(await prisma.lead.findUnique({ where: { id: theirs }, include: { activities: true, messages: true } })).toEqual(before);
  });

  it("never shows up in the list or the feed", async () => {
    signInAs("south");
    expect((await (await leads.GET()).json()).map((lead: { id: string }) => lead.id)).toEqual(["lead-south"]);
    const page = await (await feed.GET(new Request("http://test/api"))).json();
    expect(page.leads.map((lead: { id: string }) => lead.id)).toEqual(["lead-south"]);
    expect(page.total).toBe(1);
  });
});

describe("your own workspace", () => {
  it("works as before", async () => {
    signInAs("north");
    expect((await action.POST(send("POST", { leadId: "lead-north", action: "assign" }))).status).toBe(200);
    expect((await followup.POST(send("POST", { leadId: "lead-north", op: "add-note", note: "Clean title" }))).status).toBe(200);
    const { activities } = await (await activity.GET(new Request("http://test/api?leadId=lead-north"))).json();
    expect(activities.map((row: { summary: string }) => row.summary)).toEqual(["Note added", "Assigned to north@example.com", "Note from north"]);
  });

  it("lets you give a car to a teammate, but not to someone at another dealership", async () => {
    await prisma.user.create({ data: { id: "user-casey", email: "casey@example.com", password: "!", workspaceId: "north" } });
    signInAs("north");
    const give = (assigneeId: string) => action.POST(send("POST", { leadId: "lead-north", action: "assign", assigneeId }));
    expect((await give("user-south")).status).toBe(404);
    expect(await (await give("user-casey")).json()).toMatchObject({ assignedTo: "casey@example.com" });
    // It's Casey's now, so a member can't take it back.
    expect((await give("user-north")).status).toBe(403);
    expect(await prisma.lead.findUnique({ where: { id: "lead-north" } })).toMatchObject({ assignedToId: "user-casey" });
  });

  it("has its own buy box", async () => {
    signInAs("north");
    await buybox.PUT(send("PUT", { maxMileage: 45000, targetMinGross: 4000, radiusMiles: 50 }));
    signInAs("south");
    expect(await (await buybox.GET()).json()).toMatchObject({ persisted: false });
    signInAs("north");
    expect(await (await buybox.GET()).json()).toMatchObject({ persisted: true, config: { maxMileage: 45000 } });
  });
});

describe("workspaceDb", () => {
  const south = workspaceDb("south");

  it("overrules a workspace the caller asks for", async () => {
    expect(await south.lead.findMany({ where: { workspaceId: "north" }, select: { id: true } })).toEqual([{ id: "lead-south" }]);
    const made = await south.lead.create({ data: { ...car("north"), id: "made" } });
    expect(made.workspaceId).toBe("south");
    await south.lead.delete({ where: { id: "made" } });
  });

  it("changes and deletes only its own rows in bulk", async () => {
    expect(await south.lead.updateMany({ data: { stage: "Contacted" } })).toEqual({ count: 1 });
    expect(await south.activity.deleteMany()).toEqual({ count: 1 });
    expect(await south.lead.count()).toBe(1);
    expect(await prisma.lead.count({ where: { stage: "Contacted" } })).toBe(1);
    expect(await prisma.activity.count({ where: { leadId: "lead-north" } })).toBeGreaterThan(0);
  });

  it("can't move a lead out, or hand one to someone in another workspace", async () => {
    await south.lead.update({ where: { id: "lead-south" }, data: { workspaceId: "north", stage: "Appraisal" } });
    expect(await prisma.lead.findUnique({ where: { id: "lead-south" } })).toMatchObject({ workspaceId: "south", stage: "Appraisal" });
    await expect(south.lead.update({ where: { id: "lead-south" }, data: { assignee: { connect: { id: "user-north" } } } })).rejects.toThrow();
    expect((await south.lead.update({ where: { id: "lead-south" }, data: { assignee: { connect: { id: "user-south" } } } })).assignedToId).toBe("user-south");
    // A bare id would skip that check, so it isn't accepted at all.
    await expect(south.lead.updateMany({ data: { assignedToId: "user-north" } })).rejects.toThrow(/assignee\.connect/);
  });

  it("can't look up or change one entry of another lead's history", async () => {
    const theirs = (await prisma.message.findFirst({ where: { leadId: "lead-north" } }))!;
    expect(await south.message.findUnique({ where: { id: theirs.id } })).toBeNull();
    expect(await workspaceDb("north").message.findUnique({ where: { id: theirs.id } })).toEqual(theirs);
    await expect(south.message.update({ where: { id: theirs.id }, data: { content: "changed" } })).rejects.toThrow();
    expect(await south.message.findMany({ where: { lead: { make: "Honda" } } })).toHaveLength(1);
  });

  it("won't add history to a lead it can't see", async () => {
    await expect(south.message.create({ data: { leadId: "lead-north", role: "user", content: "x" } })).rejects.toThrow();
    await expect(south.activity.createMany({ data: [{ leadId: "lead-north", type: "x", summary: "x" }] })).rejects.toThrow(/isn't limited/);
    // Or move its own over there.
    const mine = await south.message.create({ data: { leadId: "lead-south", role: "user", content: "x" } });
    await expect(south.message.update({ where: { id: mine.id }, data: { leadId: "lead-north" } })).rejects.toThrow(/for good/);
  });

  it("keeps password resets with people it can see", async () => {
    const reset = { tokenHash: "reset", madeBy: "south@example.com", expiresAt: new Date(Date.now() + 60_000) };
    await expect(south.passwordReset.create({ data: { ...reset, userId: "user-north" } })).rejects.toThrow();
    const mine = await south.passwordReset.create({ data: { ...reset, userId: "user-south" } });
    expect(await workspaceDb("north").passwordReset.findMany()).toEqual([]);
    expect(await workspaceDb("north").passwordReset.deleteMany()).toEqual({ count: 0 });
    await expect(south.passwordReset.update({ where: { id: mine.id }, data: { userId: "user-north" } })).rejects.toThrow(/for good/);
    expect(await south.passwordReset.deleteMany()).toEqual({ count: 1 });
  });

  it("keeps people and invites inside their own workspace", async () => {
    expect((await south.user.findMany({ select: { id: true } })).map(({ id }) => id)).toEqual(["user-south"]);
    expect(await south.user.findUnique({ where: { email: "north@example.com" } })).toBeNull();
    await expect(south.user.update({ where: { id: "user-north" }, data: { role: "admin" } })).rejects.toThrow();
    await expect(south.user.delete({ where: { id: "user-north" } })).rejects.toThrow();
    // Their car can't be taken from the person's side either.
    await expect(south.user.update({ where: { id: "user-south" }, data: { assignedLeads: { connect: { id: "lead-north" } } } })).rejects.toThrow(/from its own side/);
    await expect(south.user.update({ where: { id: "user-south" }, data: { passwordReset: { connect: { id: "x" } } } })).rejects.toThrow(/from its own side/);
    expect(await south.user.count({ where: { assignedLeads: { none: { stage: "Lost" } } } })).toBe(1);
    const invite = { email: "new@example.com", tokenHash: "hash", invitedBy: "south@example.com", expiresAt: new Date(Date.now() + 60_000) };
    const made = await south.invite.create({ data: { ...invite, workspaceId: "north" } });
    expect(made.workspaceId).toBe("south");
    expect(await workspaceDb("north").invite.findMany()).toEqual([]);
    await expect(workspaceDb("north").invite.delete({ where: { id: made.id } })).rejects.toThrow();
    await south.invite.delete({ where: { id: made.id } });
  });

  it("keeps a dealership from being deleted while it owns anything", async () => {
    await expect(prisma.workspace.delete({ where: { id: "north" } })).rejects.toThrow();
  });
});

it("no route reaches workspace data through the unlimited client", () => {
  const routes = (readdirSync("src/app/api", { recursive: true }) as string[]).filter((file) => file.endsWith("route.ts"));
  expect(routes.length).toBeGreaterThan(8);
  for (const file of routes) {
    const source = readFileSync(path.join("src/app/api", file), "utf8");
    expect(source, file).not.toMatch(/\bprisma\.(user|passwordReset|teamEvent|invite|lead|activity|message|buyBox)\b/);
  }
});
