// Two dealerships in one real database, through the real routes. Mocks would
// only prove that a filter was written; this proves that it works.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { dir } = vi.hoisted(() => {
  const [fs, os, path] = [require("node:fs"), require("node:os"), require("node:path")] as [typeof import("node:fs"), typeof import("node:os"), typeof import("node:path")];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spotr-workspaces-"));
  process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
  process.env.GEMINI_API_KEY = "test-key";
  return { dir };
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
  execFileSync(process.execPath, ["prisma/migrate.js"], { stdio: "ignore" });
  for (const name of ["north", "south"]) {
    await prisma.workspace.create({ data: { id: name } });
    await prisma.user.create({ data: { id: `user-${name}`, email: `${name}@example.com`, password: "!", workspaceId: name } });
    await prisma.lead.create({ data: car(name) });
    await prisma.activity.create({ data: { leadId: `lead-${name}`, type: "note_added", summary: `Note from ${name}` } });
    await prisma.message.create({ data: { leadId: `lead-${name}`, role: "user", content: `Message from ${name}` } });
  }
}, 30_000);

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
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

  it("won't add history to a lead it can't see", async () => {
    await expect(south.message.create({ data: { leadId: "lead-north", role: "user", content: "x" } })).rejects.toThrow();
    await expect(south.activity.createMany({ data: [{ leadId: "lead-north", type: "x", summary: "x" }] })).rejects.toThrow(/isn't limited/);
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
    expect(source, file).not.toMatch(/\bprisma\.(lead|activity|message|buyBox)\b/);
  }
});
