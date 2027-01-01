// Invites, password resets, roles and removal through the real routes, on a real database.
import bcrypt from "bcryptjs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const database = await vi.hoisted(async () => (await import("@/test/database")).createTestDatabase());

const getServerSession = vi.fn();
vi.mock("next-auth", () => ({ getServerSession: () => getServerSession() }));
const rateLimit = vi.fn((_key: string) => true);
vi.mock("@/lib/rateLimit", () => ({ rateLimit: (key: string) => rateLimit(key), clientIp: () => "test-ip" }));

import * as accessRequests from "@/app/api/access-requests/route";
import * as accept from "@/app/api/invites/accept/route";
import * as open from "@/app/api/invites/open/route";
import * as resetAccept from "@/app/api/resets/accept/route";
import * as resetOpen from "@/app/api/resets/open/route";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { createDemo } from "@/lib/demo";
import { workspaceDb } from "@/lib/db/workspaceDb";
import { createInvite, createReset, deleteOldTeamRecords } from "@/lib/team";
import * as history from "./history/route";
import * as invites from "./invites/route";
import * as resets from "./resets/route";
import * as team from "./route";

const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = "violet-harbor-engine-41";
const OLD_PASSWORD = "copper-meadow-lantern-7";

/** Signs in as someone in the database. `session` is what their cookie claims. */
const as = (id: string, workspaceId = "north", session = {}) =>
  getServerSession.mockResolvedValue({ user: { id, email: `${id}@north.example`, workspaceId, sessionVersion: 0, ...session } });

const send = (method: string, body?: unknown, query = "") =>
  new Request(`http://test/api${query}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const invite = (email: string, role = "member") => invites.POST(send("POST", { email, role }));
const openLink = (token: string) => open.POST(send("POST", { token }));
const join = (token: string, password = PASSWORD) => accept.POST(send("POST", { token, password }));
const setRole = (id: string, role: string) => team.PATCH(send("PATCH", { id, role }));
const remove = (id: string) => team.DELETE(send("DELETE", undefined, `?id=${id}`));
const reset = (id: string) => resets.POST(send("POST", { id }));
const cancelReset = (id: string) => resets.DELETE(send("DELETE", undefined, `?id=${id}`));
const openReset = (token: string) => resetOpen.POST(send("POST", { token }));
const setPassword = (token: string, password = PASSWORD) => resetAccept.POST(send("POST", { token, password }));
const tokenOf = async (response: Response) => ((await response.json()) as { token: string }).token;
const load = async () => (await (await team.GET()).json()) as { canManage: boolean; people: { id: string; email: string; role: string; openCars: number; you: boolean; locked: boolean; resetLink: { madeBy: string } | null }[]; invites: { id: string; email: string; role: string }[]; history: HistoryPage };

interface HistoryPage {
  entries: { id: string; type: string; actor: string; person: string }[];
  more: boolean;
}

const signIn = (email: string, password: string) => (authOptions.providers[0] as any).options.authorize({ email, password }, { headers: {} });
const ada = { id: "ada", email: "ada@north.example", workspaceId: "north", sessionVersion: 0, demo: false, db: workspaceDb("north") };
/** The team's history as "type actor > person", oldest first, the way `viewer` sees it. */
const historyFor = async (viewer: string, session = {}) => {
  as(viewer, "north", session);
  return (await load()).history.entries.map(({ type, actor, person }) => `${type} ${actor.split("@")[0]} > ${person.split("@")[0]}`).reverse();
};
/** What NextAuth does on every request from someone already signed in. */
const nextRequest = (sub: string, sessionVersion = 0) => authOptions.callbacks!.jwt!({ token: { sub, sessionVersion }, user: undefined, account: null } as any);

beforeEach(async () => {
  vi.clearAllMocks();
  for (const table of [prisma.teamEvent, prisma.activity, prisma.lead, prisma.invite, prisma.buyBox, prisma.user]) await (table as typeof prisma.lead).deleteMany();
  await prisma.workspace.deleteMany({ where: { id: { not: "default" } } });
  await prisma.workspace.createMany({ data: [{ id: "north" }, { id: "south" }] });
  await prisma.user.createMany({
    data: [
      { id: "ada", email: "ada@north.example", password: "!", role: "admin", workspaceId: "north" },
      { id: "ben", email: "ben@north.example", password: "!", role: "admin", workspaceId: "north" },
      { id: "cam", email: "cam@north.example", password: bcrypt.hashSync(OLD_PASSWORD, 4), role: "member", workspaceId: "north" },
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
    const { token } = await createInvite(ada, "old@north.example", "member", new Date(Date.now() - 7 * DAY_MS));
    const fresh = await tokenOf(await invite("new@north.example"));
    expect((await openLink(token)).status).toBe(404);
    expect((await join(token)).status).toBe(404);
    expect((await load()).invites.map(({ email }) => email)).toEqual(["new@north.example"]);
    expect((await deleteOldTeamRecords())[0].count).toBe(1);
    expect((await openLink(fresh)).status).toBe(200);
  });

  it("is replaced when they're invited again", async () => {
    const first = await tokenOf(await invite("dee@north.example"));
    const again = await (await invite("dee@north.example", "admin")).json();
    expect(again).toMatchObject({ email: "dee@north.example", replaced: true });
    const second = again.token;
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
    // It would show up as one of the demo's people, by name.
    expect((await invite("alex-12345678@demo.invalid")).status).toBe(400);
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
    expect((await reset("cam")).status).toBe(429);
    expect((await openReset(token)).status).toBe(429);
    expect((await setPassword(token)).status).toBe(429);
    rateLimit.mockReturnValue(true);
    expect((await open.POST(send("POST", { token: "x".repeat(9000) }))).status).toBe(413);
  });
});

describe("a password reset", () => {
  it("lets someone back in with a new password, and signs out whoever used the old one", async () => {
    const response = await reset("cam");
    expect(response.status).toBe(201);
    const { token, ...rest } = await response.json();
    expect(rest).toEqual({ email: "cam@north.example", replaced: false });
    getServerSession.mockResolvedValue(null);

    // Until it's used, nothing has changed for them.
    expect(await (await openReset(token)).json()).toEqual({ email: "cam@north.example", madeBy: "ada@north.example", linksMade: 0 });
    expect(await signIn("cam@north.example", OLD_PASSWORD)).toMatchObject({ id: "cam" });
    expect(await nextRequest("cam")).toMatchObject({ role: "member" });

    expect((await setPassword(token)).status).toBe(201);
    expect(await signIn("cam@north.example", OLD_PASSWORD)).toBeNull();
    expect(await signIn("cam@north.example", PASSWORD)).toMatchObject({ id: "cam", role: "member", workspaceId: "north" });
    await expect(nextRequest("cam")).rejects.toThrow(/revoked/);

    expect((await openReset(token)).status).toBe(404);
    expect((await setPassword(token, "another-good-harbor-3")).status).toBe(404);
    expect(await signIn("cam@north.example", PASSWORD)).not.toBeNull();
  });

  it("changes the password once when the link is used twice at the same moment", async () => {
    const token = await tokenOf(await reset("cam"));
    const statuses = (await Promise.all([setPassword(token), setPassword(token, "another-good-harbor-3")])).map(({ status }) => status);
    expect(statuses.sort()).toEqual([201, 404]);
    expect(await prisma.user.findUnique({ where: { id: "cam" } })).toMatchObject({ sessionVersion: 1 });
  });

  it("asks for a better password without using up the link", async () => {
    const token = await tokenOf(await reset("cam"));
    expect((await setPassword(token, "short")).status).toBe(400);
    expect((await setPassword(token)).status).toBe(201);
  });

  it("can't be rebuilt from the database, or read back from the API", async () => {
    const token = await tokenOf(await reset("cam"));
    expect(JSON.stringify(await prisma.passwordReset.findMany())).not.toContain(token);
    expect(JSON.stringify(await load())).not.toMatch(/tokenHash|"password"/);
  });

  it("stops working after a day, when it's replaced, and when it's cancelled", async () => {
    const { token: old } = await createReset(ada, "cam", new Date(Date.now() - DAY_MS));
    expect((await openReset(old)).status).toBe(404);
    expect((await setPassword(old)).status).toBe(404);

    const first = await tokenOf(await reset("cam"));
    const second = await (await reset("cam")).json();
    expect(second.replaced).toBe(true);
    expect((await openReset(first)).status).toBe(404);
    expect((await openReset(second.token)).status).toBe(200);
    expect((await cancelReset("cam")).status).toBe(200);
    expect((await setPassword(second.token)).status).toBe(404);
    expect((await cancelReset("cam")).status).toBe(404);
    expect(await signIn("cam@north.example", OLD_PASSWORD)).not.toBeNull();
  });

  it("shows admins a link that's waiting, and nobody else", async () => {
    await reset("cam");
    const waiting = async (viewer: string) => {
      as(viewer);
      return (await load()).people.find(({ id }) => id === "cam")!.resetLink?.madeBy;
    };
    expect(await waiting("ben")).toBe("ada@north.example");
    expect(await waiting("cam")).toBeUndefined();
  });

  it("cancels the links that person made, since someone else may have been using their account", async () => {
    as("ben");
    const theirInvite = await tokenOf(await invite("spare@north.example", "admin"));
    const theirReset = await tokenOf(await reset("cam"));
    as("ada");
    const mine = await tokenOf(await invite("dee@north.example"));
    const token = await tokenOf(await reset("ben"));
    expect(await (await openReset(token)).json()).toMatchObject({ linksMade: 2 });
    expect((await setPassword(token)).status).toBe(201);
    expect((await openLink(theirInvite)).status).toBe(404);
    expect((await openReset(theirReset)).status).toBe(404);
    expect((await openLink(mine)).status).toBe(200);
  });

  it("never opens the account that runs Spotr, even if the link came first", async () => {
    const token = await tokenOf(await reset("cam"));
    await prisma.user.update({ where: { id: "cam" }, data: { operator: true } });
    expect((await openReset(token)).status).toBe(404);
    expect((await setPassword(token)).status).toBe(404);
    expect((await reset("cam")).status).toBe(403);
  });

  it("goes away with the person it's for", async () => {
    const token = await tokenOf(await reset("cam"));
    expect((await remove("cam")).status).toBe(200);
    expect((await setPassword(token)).status).toBe(404);
    expect(await prisma.passwordReset.count()).toBe(0);
  });
});

describe("the team's history", () => {
  it("says who did what, to admins, and to everyone else what's about them", async () => {
    await join(await tokenOf(await invite("dee@north.example")));
    await setRole("ben", "member");
    await setRole("ben", "member"); // Nothing changed, so there's nothing to say.
    await setPassword(await tokenOf(await reset("cam")));
    await remove("ben");
    const everything = ["joined ada > dee", "role_changed ada > ben", "password_reset ada > cam", "removed ada > ben"];
    expect(await historyFor("ada")).toEqual(everything);
    expect(await historyFor("cam", { sessionVersion: 1 })).toEqual(["password_reset ada > cam"]);
    as("zoe", "south");
    expect((await load()).history).toEqual({ entries: [], more: false });
  });

  // An admin who makes a reset link could use it themselves, so nothing they do next may hide that.
  it("can't be covered up by another link, another reset, or removing the person", async () => {
    await setPassword(await tokenOf(await reset("cam")));
    await reset("cam");
    expect(await historyFor("cam", { sessionVersion: 1 })).toEqual(["password_reset ada > cam"]);
    as("ben");
    await setPassword(await tokenOf(await reset("cam")), "another-good-harbor-3");
    expect(await historyFor("cam", { sessionVersion: 2 })).toEqual(["password_reset ada > cam", "password_reset ben > cam"]);
    as("ada");
    await remove("cam");
    await join(await tokenOf(await invite("cam@north.example")));
    expect(await historyFor("ben")).toEqual(["password_reset ada > cam", "password_reset ben > cam", "removed ada > cam", "joined ada > cam"]);
  });

  it("can be read all the way back, so nobody can bury an entry", async () => {
    await setPassword(await tokenOf(await reset("cam")));
    const noise = Array.from({ length: 230 }, (_, index) => ({ workspaceId: "north", type: "role_changed", actor: "ada@north.example", person: "cam@north.example", role: "admin", createdAt: new Date(Date.now() + index) }));
    await prisma.teamEvent.createMany({ data: noise });
    const elsewhere = await prisma.teamEvent.create({ data: { workspaceId: "south", type: "removed", actor: "zoe@south.example", person: "yan@south.example" } });

    for (const [viewer, session] of [["ben", {}], ["cam", { sessionVersion: 1 }]] as const) {
      as(viewer, "north", session);
      let page = (await load()).history;
      const seen = [...page.entries];
      while (page.more) {
        page = await (await history.GET(send("GET", undefined, `?before=${seen.at(-1)!.id}`))).json();
        seen.push(...page.entries);
      }
      expect(seen).toHaveLength(231);
      expect(new Set(seen.map(({ id }) => id)).size).toBe(231);
      expect(seen.at(-1)).toMatchObject({ type: "password_reset", actor: "ada@north.example" });
      expect(seen.map(({ id }) => id)).not.toContain(elsewhere.id);
    }
    getServerSession.mockResolvedValue(null);
    expect((await history.GET(send("GET"))).status).toBe(401);
  });

  it("isn't written when the change doesn't happen", async () => {
    await setRole("ada", "member");
    await remove("nobody");
    await setPassword("not-a-token");
    const token = await tokenOf(await reset("cam"));
    await Promise.all([setPassword(token), setPassword(token)]);
    expect(await historyFor("ada")).toEqual(["password_reset ada > cam"]);
  });

  it("goes after 90 days", async () => {
    await setRole("cam", "admin");
    await deleteOldTeamRecords(new Date(Date.now() + 89 * DAY_MS));
    expect(await prisma.teamEvent.count()).toBe(1);
    await deleteOldTeamRecords(new Date(Date.now() + 91 * DAY_MS));
    expect(await prisma.teamEvent.count()).toBe(0);
  });
});

describe("who can manage a team", () => {
  /** Everything only an admin may do, aimed at someone they'd otherwise be able to change. */
  const attempts = (target: string, inviteId: string) => ({
    invite: () => invite("dee@north.example"),
    "cancel an invite": () => invites.DELETE(send("DELETE", undefined, `?id=${inviteId}`)),
    "change a role": () => setRole(target, "admin"),
    "make a reset link": () => reset(target),
    "cancel a reset link": () => cancelReset(target),
    remove: () => remove(target),
  });
  const everything = async () => JSON.stringify([await prisma.user.findMany({ orderBy: { id: "asc" } }), await prisma.invite.findMany(), await prisma.passwordReset.findMany()]);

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
    expect(await load()).toMatchObject({ canManage: false, people: [{ you: false }, { you: false }, { you: true }] });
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
    expect((await reset("cam")).status).toBe(404);
    expect((await cancelReset("cam")).status).toBe(404);
    expect((await remove("cam")).status).toBe(404);
    expect(await everything()).toBe(before);
  });

  it("one admin can't use up the limit the others need to stop them", async () => {
    rateLimit.mockImplementation((key) => key !== "team-changes:ben");
    as("ben");
    expect((await setRole("cam", "admin")).status).toBe(429);
    as("ada");
    expect((await remove("ben")).status).toBe(200);
    rateLimit.mockImplementation(() => true);
  });

  it("nobody changes their own account, or the one that runs Spotr", async () => {
    expect((await setRole("ada", "member")).status).toBe(409);
    expect((await remove("ada")).status).toBe(409);
    expect((await reset("ada")).status).toBe(409);
    await prisma.user.update({ where: { id: "ben" }, data: { operator: true } });
    expect((await load()).people.filter(({ locked }) => locked).map(({ id }) => id)).toEqual(["ben"]);
    expect((await setRole("ben", "member")).status).toBe(403);
    expect((await remove("ben")).status).toBe(403);
    expect((await reset("ben")).status).toBe(403);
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
    const intoCam = await tokenOf(await reset("cam"));
    as("ada");
    const mine = await tokenOf(await invite("dee@north.example"));
    expect((await change()).status).toBe(200);
    expect((await openLink(theirs)).status).toBe(404);
    expect((await openReset(intoCam)).status).toBe(404);
    expect((await openLink(mine)).status).toBe(200);
  });

  it.each([
    ["being removed", () => remove("ben")],
    ["having their password reset", async () => setPassword(await tokenOf(await reset("ben")))],
  ])("an admin who's %s can't slip in one last invite", async (_how, change) => {
    // Their request gets past the door while they're still in, then holds its body back.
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
    expect((await change()).ok).toBe(true);
    finish();
    expect((await late).status).toBe(403);
    expect(await prisma.invite.count()).toBe(0);
  });

  it("always leaves an admin, even when two remove each other at once", async () => {
    const from = (id: string, target: string) => {
      getServerSession.mockResolvedValueOnce({ user: { id, email: `${id}@north.example`, workspaceId: "north", sessionVersion: 0 } });
      return remove(target);
    };
    const statuses = (await Promise.all([from("ada", "ben"), from("ben", "ada")])).map(({ status }) => status);
    expect(statuses.sort()).toEqual([200, 403]);
    expect(await prisma.user.count({ where: { workspaceId: "north", role: "admin" } })).toBe(1);
  });
});
