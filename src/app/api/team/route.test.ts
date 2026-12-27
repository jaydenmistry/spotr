// Invites, roles and removal through the real routes, on a real database.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const database = await vi.hoisted(async () => (await import("@/test/database")).createTestDatabase());

const getServerSession = vi.fn();
vi.mock("next-auth", () => ({ getServerSession: () => getServerSession() }));
const rateLimit = vi.fn((_key: string) => true);
vi.mock("@/lib/rateLimit", () => ({ rateLimit: (key: string) => rateLimit(key), clientIp: () => "test-ip" }));

import * as accessRequests from "@/app/api/access-requests/route";
import * as accept from "@/app/api/invites/accept/route";
import * as open from "@/app/api/invites/open/route";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { createDemo } from "@/lib/demo";
import { workspaceDb } from "@/lib/db/workspaceDb";
import { createInvite, deleteExpiredInvites } from "@/lib/team";
import * as invites from "./invites/route";
import * as team from "./route";

const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = "violet-harbor-engine-41";

/** Signs in as someone in the database. `session` is what their cookie claims. */
const as = (id: string, workspaceId = "north", session = {}) =>
  getServerSession.mockResolvedValue({ user: { id, email: `${id}@north.example`, workspaceId, ...session } });

const send = (method: string, body?: unknown, query = "") =>
  new Request(`http://test/api${query}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const invite = (email: string, role = "member") => invites.POST(send("POST", { email, role }));
const openLink = (token: string) => open.POST(send("POST", { token }));
const join = (token: string, password = PASSWORD) => accept.POST(send("POST", { token, password }));
const setRole = (id: string, role: string) => team.PATCH(send("PATCH", { id, role }));
const remove = (id: string) => team.DELETE(send("DELETE", undefined, `?id=${id}`));
const tokenOf = async (response: Response) => ((await response.json()) as { token: string }).token;
const load = async () => (await (await team.GET()).json()) as { canManage: boolean; people: { id: string; email: string; role: string; openCars: number; you: boolean; locked: boolean }[]; invites: { id: string; email: string; role: string }[] };

const signIn = (email: string, password: string) => (authOptions.providers[0] as any).options.authorize({ email, password }, { headers: {} });
/** What NextAuth does on every request from someone already signed in. */
const nextRequest = (sub: string, sessionVersion = 0) => authOptions.callbacks!.jwt!({ token: { sub, sessionVersion }, user: undefined, account: null } as any);

beforeEach(async () => {
  vi.clearAllMocks();
  for (const table of [prisma.activity, prisma.lead, prisma.invite, prisma.buyBox, prisma.user]) await (table as typeof prisma.lead).deleteMany();
  await prisma.workspace.deleteMany({ where: { id: { not: "default" } } });
  await prisma.workspace.createMany({ data: [{ id: "north" }, { id: "south" }] });
  await prisma.user.createMany({
    data: [
      { id: "ada", email: "ada@north.example", password: "!", role: "admin", workspaceId: "north" },
      { id: "ben", email: "ben@north.example", password: "!", role: "admin", workspaceId: "north" },
      { id: "cam", email: "cam@north.example", password: "!", role: "member", workspaceId: "north" },
      { id: "zoe", email: "zoe@south.example", password: "!", role: "admin", workspaceId: "south" },
    ],
  });
  as("ada");
});

afterAll(async () => {
  await prisma.$disconnect();
  database.remove();
});

describe("an invite", () => {
  it("opens one account, with the email and role it was made for", async () => {
    const response = await invite(" Dee@North.example ", "admin");
    expect(response.status).toBe(201);
    const token = await tokenOf(response);
    getServerSession.mockResolvedValue(null);

    expect(await (await openLink(token)).json()).toEqual({ email: "dee@north.example", role: "admin", invitedBy: "ada@north.example" });
    expect((await join(token)).status).toBe(201);
    expect(await signIn("dee@north.example", PASSWORD)).toMatchObject({ role: "admin", workspaceId: "north", operator: false });

    expect((await openLink(token)).status).toBe(404);
    expect((await join(token)).status).toBe(404);
    expect(await prisma.invite.count()).toBe(0);
  });

  it("can't be rebuilt from the database, or read back from the API", async () => {
    const token = await tokenOf(await invite("dee@north.example"));
    expect(token).toMatch(/^[\w-]{43}$/);
    const [stored] = await prisma.invite.findMany();
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(Object.keys((await load()).invites[0]).sort()).toEqual(["email", "expiresAt", "id", "invitedBy", "role"]);
  });

  it("makes one account when the link is used twice at the same moment", async () => {
    const token = await tokenOf(await invite("dee@north.example"));
    const statuses = (await Promise.all([join(token), join(token)])).map(({ status }) => status);
    expect(statuses.sort()).toEqual([201, 404]);
    expect(await prisma.user.count({ where: { email: "dee@north.example" } })).toBe(1);
  });

  it("asks for a better password without using up the link", async () => {
    const token = await tokenOf(await invite("dee@north.example"));
    for (const weak of ["", "short", "password-password", "dee@north-is-my-email".slice(0, 5), "x".repeat(12), `${PASSWORD}${"-long".repeat(12)}`]) {
      expect((await join(token, weak)).status, weak).toBe(400);
    }
    expect((await join(token)).status).toBe(201);
  });

  it("stops working after a week, and is then deleted", async () => {
    const admin = { id: "ada", email: "ada@north.example", workspaceId: "north", demo: false, db: workspaceDb("north") };
    const token = await createInvite(admin, "old@north.example", "member", new Date(Date.now() - 7 * DAY_MS));
    const fresh = await tokenOf(await invite("new@north.example"));
    expect((await openLink(token)).status).toBe(404);
    expect((await join(token)).status).toBe(404);
    expect((await load()).invites.map(({ email }) => email)).toEqual(["new@north.example"]);
    expect((await deleteExpiredInvites()).count).toBe(1);
    expect((await openLink(fresh)).status).toBe(200);
  });

  it("is replaced when they're invited again", async () => {
    const first = await tokenOf(await invite("dee@north.example"));
    const second = await tokenOf(await invite("dee@north.example", "admin"));
    expect((await openLink(first)).status).toBe(404);
    expect(await (await openLink(second)).json()).toMatchObject({ role: "admin" });
    expect((await load()).invites).toHaveLength(1);
  });

  it("can be cancelled", async () => {
    const token = await tokenOf(await invite("dee@north.example"));
    const [{ id }] = (await load()).invites;
    expect((await invites.DELETE(send("DELETE", undefined, `?id=${id}`))).status).toBe(200);
    expect((await join(token)).status).toBe(404);
    expect((await invites.DELETE(send("DELETE", undefined, `?id=${id}`))).status).toBe(404);
  });

  it("turns away addresses that can't use one", async () => {
    expect((await invite("not an email")).status).toBe(400);
    expect((await invite("dee@north.example", "operator")).status).toBe(400);
    expect((await invite("cam@north.example")).status).toBe(409);

    // An account at another dealership is only mentioned to whoever holds the link.
    const elsewhere = await invite("zoe@south.example");
    expect(elsewhere.status).toBe(201);
    const response = await join(await tokenOf(elsewhere));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/already has a Spotr account/);
    expect(await prisma.user.findUnique({ where: { email: "zoe@south.example" } })).toMatchObject({ workspaceId: "south", password: "!" });
  });

  it("has a limit on how many can wait at once", async () => {
    const waiting = Array.from({ length: 50 }, (_, index) => ({ workspaceId: "north", email: `p${index}@north.example`, tokenHash: `${index}`, invitedBy: "ada@north.example", expiresAt: new Date(Date.now() + DAY_MS) }));
    await prisma.invite.createMany({ data: waiting });
    expect((await invite("one-more@north.example")).status).toBe(409);
    // Making a new link for someone already invited adds nothing.
    expect((await invite("p1@north.example")).status).toBe(201);
  });

  it("slows down anyone who tries a lot of links", async () => {
    const token = await tokenOf(await invite("dee@north.example"));
    rateLimit.mockReturnValue(false);
    expect((await openLink(token)).status).toBe(429);
    expect((await join(token)).status).toBe(429);
    expect((await invite("eli@north.example")).status).toBe(429);
    rateLimit.mockReturnValue(true);
    expect((await open.POST(send("POST", { token: "x".repeat(9000) }))).status).toBe(413);
  });
});

describe("who can manage a team", () => {
  /** Everything only an admin may do, aimed at someone they'd otherwise be able to change. */
  const attempts = (target: string, inviteId: string) => ({
    invite: () => invite("dee@north.example"),
    "cancel an invite": () => invites.DELETE(send("DELETE", undefined, `?id=${inviteId}`)),
    "change a role": () => setRole(target, "admin"),
    remove: () => remove(target),
  });
  const everything = async () => JSON.stringify([await prisma.user.findMany({ orderBy: { id: "asc" } }), await prisma.invite.findMany()]);

  it("members can see who's on it, and nothing else", async () => {
    await invite("dee@north.example");
    // The cookie says admin, but the database is what counts.
    as("cam", "north", { role: "admin", operator: true });
    const seen = await load();
    expect(seen).toMatchObject({ canManage: false, invites: [] });
    expect(seen.people.map(({ id, role }) => [id, role])).toEqual([["ada", "admin"], ["ben", "admin"], ["cam", "member"]]);
    expect(seen.people.filter(({ you }) => you).map(({ id }) => id)).toEqual(["cam"]);
    expect(JSON.stringify(seen)).not.toContain("password");

    const before = await everything();
    const [{ id }] = await prisma.invite.findMany();
    for (const [what, attempt] of Object.entries(attempts("ben", id))) expect((await attempt()).status, what).toBe(403);
    expect(await everything()).toBe(before);
  });

  it("strangers and demo visitors can't", async () => {
    await invite("dee@north.example");
    const [{ id }] = await prisma.invite.findMany();
    getServerSession.mockResolvedValue(null);
    expect((await team.GET()).status).toBe(401);
    for (const [what, attempt] of Object.entries(attempts("cam", id))) expect((await attempt()).status, what).toBe(401);

    const visitor = await createDemo();
    getServerSession.mockResolvedValue({ user: { ...visitor, demo: true } });
    expect(await load()).toMatchObject({ canManage: false, people: [{ you: true }] });
    for (const [what, attempt] of Object.entries(attempts(visitor.id, id))) expect((await attempt()).status, what).toBe(403);
  });

  it("another dealership's admin can't reach yours", async () => {
    await invite("dee@north.example");
    const [{ id }] = await prisma.invite.findMany();
    as("zoe", "south");
    expect((await load()).people.map((person) => person.id)).toEqual(["zoe"]);
    const before = await everything();
    expect((await invites.DELETE(send("DELETE", undefined, `?id=${id}`))).status).toBe(404);
    expect((await setRole("cam", "admin")).status).toBe(404);
    expect((await remove("cam")).status).toBe(404);
    expect(await everything()).toBe(before);
  });

  it("nobody changes their own account, or the one that runs Spotr", async () => {
    expect((await setRole("ada", "member")).status).toBe(409);
    expect((await remove("ada")).status).toBe(409);
    await prisma.user.update({ where: { id: "ben" }, data: { operator: true } });
    expect((await load()).people.filter(({ locked }) => locked).map(({ id }) => id)).toEqual(["ben"]);
    expect((await setRole("ben", "member")).status).toBe(403);
    expect((await remove("ben")).status).toBe(403);
    expect((await setRole("cam", "operator")).status).toBe(400);
  });

  it("being an admin doesn't open Spotr's access requests", async () => {
    expect((await accessRequests.GET()).status).toBe(403);
    await prisma.user.update({ where: { id: "ada" }, data: { operator: true } });
    expect((await accessRequests.GET()).status).toBe(200);
  });
});

describe("changing someone's place on the team", () => {
  it("applies a new role from their next request", async () => {
    expect(await nextRequest("cam")).toMatchObject({ role: "member" });
    expect((await setRole("cam", "admin")).status).toBe(200);
    expect(await nextRequest("cam")).toMatchObject({ role: "admin", operator: false });
    as("cam");
    expect((await load()).canManage).toBe(true);
  });

  it("removing someone signs them out, frees their cars and keeps the history", async () => {
    const car = { workspaceId: "north", vin: "1HGCM82633A004352", vdp_url: "https://dealer.example/1", photo_url: "https://dealer.example/1.jpg" };
    await prisma.lead.createMany({ data: [{ ...car, id: "one", assignedToId: "cam" }, { ...car, id: "two", assignedToId: "ben" }, { ...car, id: "sold", stage: "Acquired", assignedToId: "ben" }] });
    expect((await load()).people.map(({ id, openCars }) => [id, openCars])).toEqual([["ada", 0], ["ben", 1], ["cam", 1]]);
    await prisma.activity.create({ data: { leadId: "one", type: "note_added", summary: "Note added", actor: "cam@north.example" } });
    expect(await (await remove("cam")).json()).toEqual({ unassigned: 1 });

    await expect(nextRequest("cam")).rejects.toThrow(/revoked/);
    expect(await prisma.lead.findMany({ select: { id: true, assignedToId: true }, orderBy: { id: "asc" } })).toEqual([{ id: "one", assignedToId: null }, { id: "sold", assignedToId: "ben" }, { id: "two", assignedToId: "ben" }]);
    const history = await prisma.activity.findMany({ where: { leadId: "one" }, orderBy: { createdAt: "asc" }, select: { summary: true, actor: true } });
    expect(history).toEqual([
      { summary: "Note added", actor: "cam@north.example" },
      { summary: "Unassigned cam@north.example, who left the team", actor: "ada@north.example" },
    ]);
    expect((await remove("cam")).status).toBe(404);
    expect((await invite("cam@north.example")).status).toBe(201);
  });

  it.each([
    ["removed", () => remove("ben")],
    ["made a member", () => setRole("ben", "member")],
  ])("an admin who's %s can't get back in with a link they made", async (_how, change) => {
    as("ben");
    const theirs = await tokenOf(await invite("spare@north.example", "admin"));
    as("ada");
    const mine = await tokenOf(await invite("dee@north.example"));
    expect((await change()).status).toBe(200);
    expect((await openLink(theirs)).status).toBe(404);
    expect((await openLink(mine)).status).toBe(200);
  });

  it("an admin who's being removed can't slip in one last invite", async () => {
    // Their request gets past the door while they're still an admin, then holds its body back.
    let finish!: () => void;
    const body = new ReadableStream({
      start(controller) {
        finish = () => {
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ email: "spare@north.example", role: "admin" })));
          controller.close();
        };
      },
    });
    as("ben");
    const late = invites.POST(new Request("http://test/api", { method: "POST", body, duplex: "half" } as RequestInit));
    await vi.waitFor(() => expect(rateLimit).toHaveBeenCalled());
    as("ada");
    expect((await remove("ben")).status).toBe(200);
    finish();
    expect((await late).status).toBe(403);
    expect(await prisma.invite.count()).toBe(0);
  });

  it("always leaves an admin, even when two remove each other at once", async () => {
    const from = (id: string, target: string) => {
      getServerSession.mockResolvedValueOnce({ user: { id, email: `${id}@north.example`, workspaceId: "north" } });
      return remove(target);
    };
    const statuses = (await Promise.all([from("ada", "ben"), from("ben", "ada")])).map(({ status }) => status);
    expect(statuses.sort()).toEqual([200, 403]);
    expect(await prisma.user.count({ where: { workspaceId: "north", role: "admin" } })).toBe(1);
  });
});
