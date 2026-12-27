import { prisma } from "@/lib/db/prisma";

type Args = Record<string, unknown>;
type Call = { operation: string; args: unknown; query: (args: never) => Promise<unknown> };

/**
 * Prisma, limited to one workspace. Routes get this instead of the plain
 * client, so they can't reach another dealership's data by leaving out a
 * filter: a lead id from somewhere else simply doesn't exist here.
 *
 * It covers what a dealership owns: its people and invites, leads, their
 * activity and messages, and the buy box. Everything else is left as it was,
 * which is why WorkspaceDb below doesn't offer it. A new table that belongs to
 * a workspace needs a line here and there.
 */
export function workspaceDb(workspaceId: string) {
  /** People, invites and leads carry the workspace id, and a buy box's own id is its workspace's. */
  const owned = (key: "workspaceId" | "id") => ({ operation, args, query }: Call) => {
    const scoped = { ...(args as Args) };
    const mark = (row: unknown) => ({ ...(row as Args), [key]: workspaceId });
    // Assigning a lead from the person's side would skip the check that it's one of ours.
    if ([scoped.data, scoped.create, scoped.update].flat().some((row) => (row as Args | undefined)?.assignedLeads)) {
      throw new Error("Assign a lead from its own side, with assignee.connect");
    }
    if (operation.startsWith("create")) {
      scoped.data = Array.isArray(scoped.data) ? scoped.data.map(mark) : mark(scoped.data);
    } else {
      scoped.where = mark(scoped.where);
      if (operation === "upsert") {
        scoped.create = mark(scoped.create);
        scoped.update = keepInside(scoped.update as Args, key);
      } else if (scoped.data) {
        scoped.data = keepInside(scoped.data as Args, key);
      }
    }
    return query(scoped as never);
  };

  /** An update can't move a row to another workspace, or hand a lead to someone who isn't in this one. */
  const keepInside = ({ workspace: _workspace, assignee, ...data }: Args, key: string) => {
    delete data[key];
    // A plain id can't be checked here; connecting fails if they're from another workspace.
    if (data.assignedToId) throw new Error("Assign a lead with assignee.connect, not assignedToId");
    const connect = (assignee as { connect?: Args } | undefined)?.connect;
    return assignee === undefined ? data : { ...data, assignee: connect ? { connect: { ...connect, workspaceId } } : assignee };
  };

  /** Activity and messages belong to a lead, so they follow its workspace. */
  const underLead = ({ operation, args, query }: Call) => {
    const scoped = { ...(args as Args) };
    if (operation === "create") {
      // Connecting (rather than writing leadId) fails if the lead isn't ours.
      const { leadId, ...data } = scoped.data as Args;
      scoped.data = { ...data, lead: { connect: { id: leadId, workspaceId } } };
    } else if (operation.startsWith("create") || operation === "upsert") {
      throw new Error(`${operation} on a lead's history isn't limited to a workspace; use create`);
    } else {
      const { lead, ...where } = (scoped.where ?? {}) as Args;
      scoped.where = { ...where, lead: lead ? { AND: [lead, { workspaceId }] } : { workspaceId } };
    }
    return query(scoped as never);
  };

  return prisma.$extends({
    name: "workspace",
    query: {
      user: { $allOperations: owned("workspaceId") },
      invite: { $allOperations: owned("workspaceId") },
      lead: { $allOperations: owned("workspaceId") },
      buyBox: { $allOperations: owned("id") },
      activity: { $allOperations: underLead },
      message: { $allOperations: underLead },
    },
  });
}

/** Only the tables that are safe to use from a route. Suppressed VINs are shared by every workspace on purpose. */
export type WorkspaceDb = Pick<ReturnType<typeof workspaceDb>, "user" | "invite" | "lead" | "buyBox" | "activity" | "message" | "suppressedVin" | "$transaction">;
