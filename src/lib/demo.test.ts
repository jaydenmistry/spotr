import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const database = await vi.hoisted(async () => {
  process.env.MARKETCHECK_API_KEY = "real-key";
  process.env.GEMINI_API_KEY = "test-key";
  return (await import("@/test/database")).createTestDatabase();
});

const getServerSession = vi.fn();
vi.mock("next-auth", () => ({ getServerSession: () => getServerSession() }));
const rateLimit = vi.fn((_key: string, _limit: number, _windowMs: number) => true);
vi.mock("@/lib/rateLimit", () => ({ rateLimit: (key: string, limit: number, windowMs: number) => rateLimit(key, limit, windowMs), clientIp: () => "test-ip" }));
const provider = vi.hoisted(() => vi.fn(() => Promise.reject(new Error("the demo must never call a provider"))));
vi.mock("axios", async (importOriginal) => ({ default: { ...(await importOriginal<typeof import("axios")>()).default, get: provider } }));

import * as accessRequests from "@/app/api/access-requests/route";
import * as chat from "@/app/api/chat/route";
import * as action from "@/app/api/leads/action/route";
import * as comparables from "@/app/api/leads/comparables/route";
import * as feed from "@/app/api/leads/feed/route";
import * as pull from "@/app/api/leads/fetch/route";
import * as leads from "@/app/api/leads/route";
import * as team from "@/app/api/team/route";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { createDemo, deleteExpiredDemos, DEMO_LIFETIME_MS } from "./demo";
import { DEMO_CARS } from "./demoCars";
import { demoEmail, personName } from "./demoTeam";
import { rankSamples } from "./sampleListings";

type Visitor = Awaited<ReturnType<typeof createDemo>>;
interface FeedLead {
  id: string;
  assignedTo: string | null;
  vin: string;
  listingTitle: string;
  market: { count: number } | null;
  assessment: { recommendation: string; finalOpportunityScore: number; estimatedRange: { source: string } };
}

const as = (visitor: Visitor) => getServerSession.mockResolvedValue({ user: { ...visitor, demo: true } });
const send = (body: unknown) => new Request("http://test/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const readFeed = async (query = "") => (await (await feed.GET(new Request(`http://test/api${query}`))).json()) as { leads: FeedLead[]; total: number; buyBoxPersisted: boolean };

beforeAll(async () => {
  await prisma.lead.create({
    data: { id: "real", workspaceId: "default", vin: "1HGCM82633A004352", make: "Honda", model: "Accord", year: 2020, miles: 30000, price: 24000, vdp_url: "https://dealer.example/1", photo_url: "https://dealer.example/1.jpg" },
  });
});
beforeEach(() => vi.clearAllMocks());
afterAll(async () => {
  await prisma.$disconnect();
  database.remove();
});

describe("a visitor's demo", () => {
  it("opens on sample cars priced against similar ones", async () => {
    as(await createDemo());
    const { leads: cars, buyBoxPersisted } = await readFeed();
    expect(cars.length).toBeGreaterThan(4);
    expect(cars.every(({ vin }) => vin.startsWith("SPOTR-DEMO-"))).toBe(true);
    expect(cars.filter(({ market }) => market).every(({ assessment }) => assessment.estimatedRange.source === "comparables")).toBe(true);
    expect(new Set(cars.map(({ assessment }) => assessment.recommendation)).size).toBeGreaterThan(2);
    expect(buyBoxPersisted).toBe(true);
  });

  it("never shows the dealership's cars, or lets anyone near its requests", async () => {
    as(await createDemo());
    expect((await (await leads.GET()).json()).map(({ id }: { id: string }) => id)).not.toContain("real");
    expect((await action.POST(send({ leadId: "real", action: "watch" }))).status).toBe(404);
    expect((await accessRequests.GET()).status).toBe(403);
  });

  it("is private: one visitor's changes don't reach another", async () => {
    const [first, second] = [await createDemo(), await createDemo()];
    as(first);
    const before = await readFeed();
    const [car] = before.leads;
    expect((await action.POST(send({ leadId: car.id, action: "pass", reason: "price_too_high" }))).status).toBe(200);
    expect((await readFeed()).total).toBe(before.total - 1);
    as(second);
    expect((await readFeed()).total).toBe(before.total);
    expect((await action.POST(send({ leadId: car.id, action: "unpass" }))).status).toBe(404);
  });

  it("explains each estimate with its similar cars", async () => {
    as(await createDemo());
    const car = (await readFeed()).leads.find(({ market }) => market)!;
    const body = await (await comparables.GET(new Request(`http://test/api?leadId=${car.id}`))).json();
    expect(body.provider).toBe("Sample data");
    expect(body.estimate).toEqual(car.market);
    expect(body.comparables).toHaveLength(car.market!.count);
  });

  it("pulls the remaining sample cars without calling the provider", async () => {
    as(await createDemo());
    const { total } = await readFeed();
    const waiting = DEMO_CARS.length - (await (await leads.GET()).json()).length;
    expect(await (await pull.POST(send({ limit: 1000 }))).json()).toMatchObject({ count: waiting });
    expect((await readFeed()).total).toBe(total + waiting);
    expect(await (await pull.POST(send({ limit: 1000 }))).json()).toMatchObject({ count: 0, message: expect.stringContaining("already pulled") });
    expect(provider).not.toHaveBeenCalled();
  });

  it("scores cars the way the main page does", async () => {
    as(await createDemo());
    const { leads: cars } = await readFeed();
    const onTheMainPage = rankSamples().map(({ lead, assessment }) => [lead.listingTitle, assessment.recommendation, assessment.finalOpportunityScore]);
    const inTheDemo = cars.map(({ listingTitle, assessment }) => [listingTitle, assessment.recommendation, assessment.finalOpportunityScore]);
    expect(inTheDemo).toEqual(expect.arrayContaining(onTheMainPage));
    expect(cars[0].listingTitle).toBe("2020 Porsche 911 Carrera S");
  });

  it("never looks up a made-up car with the provider, even outside a demo", async () => {
    await prisma.lead.create({ data: { id: "fixture", workspaceId: "default", vin: "SPOTR-FEED-0001", make: "Porsche", model: "911", year: 2019, miles: 21800, price: 118500 } });
    getServerSession.mockResolvedValue({ user: { id: "owner", email: "owner@example.com", workspaceId: "default" } });
    expect(await (await comparables.GET(new Request("http://test/api?leadId=fixture"))).json()).toMatchObject({ estimate: null, provider: "Sample data" });
    expect(provider).not.toHaveBeenCalled();
    await prisma.lead.delete({ where: { id: "fixture" } });
  });

  it("has a daily lid on what one visitor can write", async () => {
    as(await createDemo());
    const [car] = (await readFeed()).leads;
    rateLimit.mockImplementation((key) => !key.startsWith("demo-writes"));
    expect((await action.POST(send({ leadId: car.id, action: "watch" }))).status).toBe(429);
    expect((await readFeed()).total).toBeGreaterThan(0);
    rateLimit.mockImplementation(() => true);
  });

  it("limits practice chat, which costs real API calls", async () => {
    const visitor = await createDemo();
    as(visitor);
    rateLimit.mockImplementation((key) => !key.startsWith("chat-demo"));
    const [car] = (await readFeed()).leads;
    expect((await chat.POST(send({ leadId: car.id, message: "Hi" }))).status).toBe(429);
    rateLimit.mockImplementation(() => true);
  });
});

describe("the demo's teammates", () => {
  const readTeam = async (): Promise<{ id: string; email: string; role: string; openCars: number; you: boolean }[]> => (await (await team.GET()).json()).people;

  it("have cars of their own, and leave the visitor some", async () => {
    as(await createDemo());
    const people = await readTeam();
    expect(people.map(({ email, role, you }) => [personName(email), role, you])).toEqual([["Alex", "admin", false], ["Jordan", "member", false], ["Demo visitor", "member", true]]);
    expect(people.every(({ openCars }) => openCars > 0)).toBe(true);
    expect((await readFeed()).leads.filter(({ assignedTo }) => !assignedTo).length).toBeGreaterThan(1);
  });

  it("don't show up under My cars, which has the visitor's own", async () => {
    const visitor = await createDemo();
    as(visitor);
    const { leads: mine, total } = await readFeed("?view=mine");
    expect(mine.map(({ assignedTo }) => assignedTo)).toEqual([visitor.email, visitor.email]);
    expect(total).toBe(2);
    // Anything else falls back to the whole feed.
    expect((await readFeed("?view=everyone")).total).toBe((await readFeed()).total);
  });

  it("can be given a car, which the visitor can't take back", async () => {
    const visitor = await createDemo();
    as(visitor);
    const car = (await readFeed()).leads.find(({ assignedTo }) => !assignedTo)!;
    const jordan = demoEmail("jordan", visitor.workspaceId);
    const { id: assigneeId } = (await readTeam()).find(({ email }) => email === jordan)!;
    expect(await (await action.POST(send({ leadId: car.id, action: "assign", assigneeId }))).json()).toMatchObject({ assignedTo: jordan });
    expect((await action.POST(send({ leadId: car.id, action: "unassign" }))).status).toBe(403);

    // Someone else's Jordan isn't theirs to give cars to.
    as(await createDemo());
    const [other] = (await readFeed()).leads;
    expect((await action.POST(send({ leadId: other.id, action: "assign", assigneeId }))).status).toBe(404);
  });

  it("left a history that adds up", async () => {
    const { workspaceId } = await createDemo();
    const people = (await prisma.user.findMany({ where: { workspaceId } })).map(({ email }) => email);
    const cars = await prisma.lead.findMany({ where: { workspaceId }, include: { assignee: true, activities: { orderBy: { createdAt: "asc" } } } });
    for (const { vin, createdAt, assignee, activities } of cars) {
      const [last] = activities.filter(({ type }) => type === "assigned").slice(-1);
      expect(last?.summary.split(" to ")[1], vin!).toBe(assignee?.email);
      for (const { actor, createdAt: at } of activities) {
        expect(people, vin!).toContain(actor);
        expect(at > createdAt && at <= new Date(), vin!).toBe(true);
      }
    }
  });
});

describe("cleaning up", () => {
  it("deletes demos after a day, and nothing else", async () => {
    const start = new Date();
    const old = await createDemo(new Date(start.getTime() - DEMO_LIFETIME_MS - 1000));
    const fresh = await createDemo(start);
    await deleteExpiredDemos(start);
    expect(await prisma.workspace.findUnique({ where: { id: old.workspaceId } })).toBeNull();
    expect(await prisma.user.count({ where: { workspaceId: old.workspaceId } })).toBe(0);
    expect(await prisma.lead.count({ where: { workspaceId: old.workspaceId } })).toBe(0);
    expect(await prisma.lead.count({ where: { workspaceId: fresh.workspaceId } })).toBeGreaterThan(0);
    expect(await prisma.lead.findUnique({ where: { id: "real" } })).not.toBeNull();
  });

  it("makes room by dropping the oldest, so nobody can take every place", async () => {
    const start = new Date();
    await deleteExpiredDemos(new Date(start.getTime() + 2 * DEMO_LIFETIME_MS));
    const [oldest, middle] = [await createDemo(new Date(start.getTime() - 2000)), await createDemo(new Date(start.getTime() - 1000))];
    const newest = await createDemo(start, 2);
    const left = await prisma.workspace.findMany({ where: { kind: "demo" }, select: { id: true } });
    expect(left.map(({ id }) => id).sort()).toEqual([middle.workspaceId, newest.workspaceId].sort());
    expect(await prisma.user.findUnique({ where: { id: oldest.id } })).toBeNull();
  });
});

describe("starting one", () => {
  const authorize = () => (authOptions.providers.find((entry) => (entry as { options: { id?: string } }).options.id === "demo") as any).options.authorize({}, { headers: {} });

  it("needs no account, and gives no rights beyond the demo", async () => {
    expect(await authorize()).toMatchObject({ role: "member", email: expect.stringMatching(/@demo\.invalid$/) });
  });

  it("stops someone from starting demos in bulk", async () => {
    rateLimit.mockReturnValueOnce(false);
    const before = await prisma.workspace.count();
    await expect(authorize()).rejects.toThrow("TooManyDemos");
    expect(await prisma.workspace.count()).toBe(before);
  });

  it("doesn't show visitors a database error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = vi.spyOn(prisma, "$transaction").mockRejectedValue(new Error("SQLITE_BUSY: database is locked in /app/data/prod.db"));
    await expect(authorize()).rejects.toThrow(/^DemoFailed$/);
    broken.mockRestore();
  });

  it("can't be opened with a password", async () => {
    const { workspaceId } = await createDemo();
    const signIn = (authOptions.providers[0] as any).options.authorize;
    for (const { email } of await prisma.user.findMany({ where: { workspaceId } })) {
      for (const password of ["!", "", "password"]) expect(await signIn({ email, password }, { headers: {} })).toBeNull();
    }
  });
});
