import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/rateLimit", () => ({ rateLimit: vi.fn(() => true), clientIp: () => "test-ip" }));
vi.mock("@/lib/db/workspaceDb", async () => {
  const { prisma } = await import("@/lib/db/prisma");
  return { workspaceDb: () => prisma };
});
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    lead: { findUnique: vi.fn(), update: vi.fn() },
    activity: { create: vi.fn() },
    user: { findUnique: vi.fn() },
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  },
}));

import { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/db/prisma";
import { POST } from "./route";

const session = { user: { id: "u1", email: "buyer@spotr.test", workspaceId: "w1" } };

function post(body: unknown) {
  return POST(
    new Request("http://test/api/leads/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

const activeLead = {
  stage: "New Leads",
  watchedAt: null,
  passedAt: null,
  assignedToId: null,
  outcomeReason: null,
  outcomeNote: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  (getServerSession as Mock).mockResolvedValue(session);
});

describe("POST /api/leads/action", () => {
  it("rejects unauthenticated requests", async () => {
    (getServerSession as Mock).mockResolvedValue(null);
    const res = await post({ leadId: "l1", action: "watch" });
    expect(res.status).toBe(401);
  });

  it("rejects a session without a user id", async () => {
    (getServerSession as Mock).mockResolvedValue({ user: { email: "buyer@spotr.test", workspaceId: "w1" } });
    const res = await post({ leadId: "l1", action: "assign" });
    expect(res.status).toBe(401);
    expect(prisma.lead.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a missing leadId", async () => {
    const res = await post({ action: "watch" });
    expect(res.status).toBe(400);
  });

  it("rejects unknown actions", async () => {
    const res = await post({ leadId: "l1", action: "delete" });
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown lead", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(null);
    const res = await post({ leadId: "missing", action: "watch" });
    expect(res.status).toBe(404);
  });

  it("requires a standardized reason to pass", async () => {
    const res = await post({ leadId: "l1", action: "pass" });
    expect(res.status).toBe(400);

    const bad = await post({ leadId: "l1", action: "pass", reason: "just because" });
    expect(bad.status).toBe(400);
  });

  it("writes the lead update and activity atomically for a real mutation", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(activeLead);
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", watchedAt: new Date() });

    const res = await post({ leadId: "l1", action: "watch" });
    expect(res.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "watched", actor: "buyer@spotr.test", leadId: "l1" }),
      })
    );
  });

  it("does not write anything for a no-op action", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({
      ...activeLead,
      watchedAt: new Date("2026-07-01T00:00:00Z"),
    });

    const res = await post({ leadId: "l1", action: "watch" });
    expect(res.status).toBe(200);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.lead.update).not.toHaveBeenCalled();
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it("stores the pass reason and builds detail from the server allowlist only", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(activeLead);
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1" });

    const res = await post({
      leadId: "l1",
      action: "pass",
      reason: "price_too_high",
      note: "asking way over comps",
      detail: { sellerPhone: "555-1234", injected: true },
    });
    expect(res.status).toBe(200);

    const updateArgs = (prisma.lead.update as Mock).mock.calls[0][0];
    expect(updateArgs.data.outcomeReason).toBe("price_too_high");
    expect(updateArgs.data.outcomeNote).toBe("asking way over comps");

    const activityArgs = (prisma.activity.create as Mock).mock.calls[0][0];
    expect(activityArgs.data.type).toBe("passed");
    expect(activityArgs.data.summary).toBe("Passed — Price too high");
    expect(JSON.parse(activityArgs.data.detail)).toEqual({
      reason: "price_too_high",
      note: "asking way over comps",
    });
  });

  it("re-passing with the identical reason/note is a no-op", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({
      ...activeLead,
      passedAt: new Date("2026-07-01T00:00:00Z"),
      outcomeReason: "price_too_high",
      outcomeNote: null,
    });

    const res = await post({ leadId: "l1", action: "pass", reason: "price_too_high" });
    expect(res.status).toBe(200);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it("re-passing with a different reason applies the correction and keeps the original pass time", async () => {
    const originalPassedAt = new Date("2026-07-01T00:00:00Z");
    (prisma.lead.findUnique as Mock).mockResolvedValue({
      ...activeLead,
      passedAt: originalPassedAt,
      outcomeReason: "price_too_high",
      outcomeNote: null,
    });
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1" });

    const res = await post({ leadId: "l1", action: "pass", reason: "condition_concern" });
    expect(res.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    const updateArgs = (prisma.lead.update as Mock).mock.calls[0][0];
    expect(updateArgs.data.passedAt).toBe(originalPassedAt);
    expect(updateArgs.data.outcomeReason).toBe("condition_concern");

    const activityArgs = (prisma.activity.create as Mock).mock.calls[0][0];
    expect(activityArgs.data.summary).toBe("Pass reason updated — Condition / history concern");
  });

  it("refuses to pass a lead whose stage is already terminal", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({
      ...activeLead,
      stage: "Lost",
      outcomeReason: "seller_unavailable",
    });

    const res = await post({ leadId: "l1", action: "pass", reason: "price_too_high" });
    expect(res.status).toBe(409);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.lead.update).not.toHaveBeenCalled();
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it("unpass on a legacy Passed+Lost row keeps the Lost outcome fields", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({
      ...activeLead,
      stage: "Lost",
      passedAt: new Date("2026-07-01T00:00:00Z"),
      outcomeReason: "seller_unavailable",
      outcomeNote: "no callback",
    });
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", passedAt: null });

    const res = await post({ leadId: "l1", action: "unpass" });
    expect(res.status).toBe(200);

    const updateArgs = (prisma.lead.update as Mock).mock.calls[0][0];
    expect(updateArgs.data).toEqual({ passedAt: null });

    expect(prisma.activity.create).toHaveBeenCalledTimes(1);
    expect((prisma.activity.create as Mock).mock.calls[0][0].data.type).toBe("restored");
  });

  it("unpass clears outcome fields and logs exactly one restored activity", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({
      ...activeLead,
      passedAt: new Date("2026-07-01T00:00:00Z"),
    });
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", passedAt: null });

    const res = await post({ leadId: "l1", action: "unpass" });
    expect(res.status).toBe(200);

    const updateArgs = (prisma.lead.update as Mock).mock.calls[0][0];
    expect(updateArgs.data).toEqual({ passedAt: null, outcomeReason: null, outcomeNote: null });

    expect(prisma.activity.create).toHaveBeenCalledTimes(1);
    const activityArgs = (prisma.activity.create as Mock).mock.calls[0][0];
    expect(activityArgs.data.type).toBe("restored");
    expect(activityArgs.data.summary).toBe("Restored from Passed");
  });

  it("assigns the lead to the signed-in user and returns their email as assignedTo", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(activeLead);
    (prisma.lead.update as Mock).mockResolvedValue({
      id: "l1",
      assignedToId: "u1",
      assignee: { email: "buyer@spotr.test" },
    });

    const res = await post({ leadId: "l1", action: "assign" });
    expect(res.status).toBe(200);
    const updateArgs = (prisma.lead.update as Mock).mock.calls[0][0];
    expect(updateArgs.data).toEqual({ assignee: { connect: { id: "u1" } } });
    expect(updateArgs.include).toEqual({ assignee: { select: { email: true } } });
    const activityArgs = (prisma.activity.create as Mock).mock.calls[0][0];
    expect(activityArgs.data.summary).toBe("Assigned to buyer@spotr.test");

    const body = await res.json();
    expect(body.assignedTo).toBe("buyer@spotr.test");
    expect(body).not.toHaveProperty("assignee");
    expect(body).not.toHaveProperty("assignedToId");
  });

  it("treats assigning a lead already assigned to you as a no-op", async () => {
    (prisma.lead.findUnique as Mock)
      .mockResolvedValueOnce({ ...activeLead, assignedToId: "u1" })
      .mockResolvedValueOnce({ id: "l1", assignedToId: "u1", assignee: { email: "buyer@spotr.test" } });

    const res = await post({ leadId: "l1", action: "assign" });
    expect(res.status).toBe(200);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect((await res.json()).assignedTo).toBe("buyer@spotr.test");
  });

  it("refuses a member taking over a lead assigned to someone else", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({ ...activeLead, assignedToId: "u2" });
    (prisma.user.findUnique as Mock).mockResolvedValue({ role: "member" });

    const res = await post({ leadId: "l1", action: "assign" });
    expect(res.status).toBe(403);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" }, select: { role: true } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("refuses a member unassigning a lead assigned to someone else", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({ ...activeLead, assignedToId: "u2" });
    (prisma.user.findUnique as Mock).mockResolvedValue({ role: "member" });

    const res = await post({ leadId: "l1", action: "unassign" });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/only an admin/i);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("lets an admin reassign a lead held by someone else and records who had it", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({
      ...activeLead,
      assignedToId: "u2",
      assignee: { email: "teammate@spotr.test" },
    });
    (prisma.user.findUnique as Mock).mockResolvedValue({ role: "admin" });
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", assignee: { email: "buyer@spotr.test" } });

    const res = await post({ leadId: "l1", action: "assign" });
    expect(res.status).toBe(200);
    const updateArgs = (prisma.lead.update as Mock).mock.calls[0][0];
    expect(updateArgs.where).toEqual({ id: "l1", assignedToId: "u2" });
    expect(updateArgs.data).toEqual({ assignee: { connect: { id: "u1" } } });
    expect((prisma.activity.create as Mock).mock.calls[0][0].data.summary).toBe(
      "Reassigned from teammate@spotr.test to buyer@spotr.test"
    );
  });

  it("only writes an assignment if the assignee hasn't changed since it was checked", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(activeLead);
    (prisma.$transaction as Mock).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("No record found", { code: "P2025", clientVersion: "5" })
    );

    const res = await post({ leadId: "l1", action: "assign" });
    expect(res.status).toBe(409);
    expect((prisma.lead.update as Mock).mock.calls[0][0].where).toEqual({ id: "l1", assignedToId: null });
  });

  it("keeps a plain id filter for non-assignment actions", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(activeLead);
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", assignee: null });
    await post({ leadId: "l1", action: "watch" });
    expect((prisma.lead.update as Mock).mock.calls[0][0].where).toEqual({ id: "l1" });
  });

  it("lets an admin unassign a lead held by someone else", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({ ...activeLead, assignedToId: "u2" });
    (prisma.user.findUnique as Mock).mockResolvedValue({ role: "admin" });
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", assignedToId: null, assignee: null });

    const res = await post({ leadId: "l1", action: "unassign" });
    expect(res.status).toBe(200);
    expect((prisma.lead.update as Mock).mock.calls[0][0].data).toEqual({ assignee: { disconnect: true } });
  });

  it("doesn't look up the role for your own or unassigned leads", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(activeLead);
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", assignee: { email: "buyer@spotr.test" } });
    await post({ leadId: "l1", action: "assign" });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("unassign disconnects the assignee", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({ ...activeLead, assignedToId: "u1" });
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", assignedToId: null, assignee: null });

    const res = await post({ leadId: "l1", action: "unassign" });
    expect(res.status).toBe(200);
    expect((prisma.lead.update as Mock).mock.calls[0][0].data).toEqual({ assignee: { disconnect: true } });
    expect((await res.json()).assignedTo).toBeNull();
  });
});

describe("giving a lead to a teammate", () => {
  const unassigned = activeLead;
  const mine = { ...activeLead, assignedToId: "u1", assignee: { email: "buyer@spotr.test" } };
  const theirs = { ...activeLead, assignedToId: "u2", assignee: { email: "morgan@spotr.test" } };

  /** Someone with this role gives the lead to `assigneeId`. Casey (u3) is on the team. */
  const give = (lead: object, role: string, assigneeId: unknown = "u3") => {
    (prisma.lead.findUnique as Mock).mockResolvedValue(lead);
    (prisma.lead.update as Mock).mockResolvedValue({ id: "l1", assignee: { email: "casey@spotr.test" } });
    (prisma.user.findUnique as Mock).mockImplementation(async ({ where }) => ({ u1: { role }, u3: { id: "u3", email: "casey@spotr.test" } })[where.id as string] ?? null);
    return post({ leadId: "l1", action: "assign", assigneeId });
  };

  it.each([
    ["a member gives one nobody has", unassigned, "member", "Assigned to casey@spotr.test"],
    ["a member hands over their own", mine, "member", "Reassigned from buyer@spotr.test to casey@spotr.test"],
    ["an admin moves someone else's", theirs, "admin", "Reassigned from morgan@spotr.test to casey@spotr.test"],
  ])("%s, and the history says who did it", async (_name, lead, role, summary) => {
    const res = await give(lead, role);
    expect(res.status).toBe(200);
    expect((await res.json()).assignedTo).toBe("casey@spotr.test");
    expect((prisma.lead.update as Mock).mock.calls[0][0]).toMatchObject({
      where: { id: "l1", assignedToId: lead.assignedToId },
      data: { assignee: { connect: { id: "u3" } } },
    });
    expect((prisma.activity.create as Mock).mock.calls[0][0].data).toMatchObject({ type: "assigned", summary, actor: "buyer@spotr.test" });
  });

  it.each([
    ["a member moving someone else's", theirs, "member", "u3", 403],
    ["someone who isn't on the team", unassigned, "admin", "gone", 404],
    ["an id that isn't one", unassigned, "admin", null, 400],
    ["an id that isn't one", unassigned, "admin", { not: "" }, 400],
  ])("refuses %s, and writes nothing", async (_name, lead, role, assigneeId, status) => {
    expect((await give(lead, role, assigneeId)).status).toBe(status);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does nothing when they already have it", async () => {
    const res = await give({ ...theirs, assignedToId: "u3", assignee: { email: "casey@spotr.test" } }, "admin");
    expect((await res.json()).assignedTo).toBe("casey@spotr.test");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
