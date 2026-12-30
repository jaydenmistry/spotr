import { prisma } from "@/lib/db/prisma";

type Args = Record<string, unknown>;
type Call = { operation: string; args: unknown; query: (args: never) => Promise<unknown> };

/**
 * Prisma, limited to one workspace. Routes get this instead of the plain
 * client, so they can't reach another dealership's data by leaving out a
 * filter: a lead id from somewhere else simply doesn't exist here.
 *
 * It covers what a dealership owns: its people, their password resets and
 * history, invites, leads, their activity and messages, and the buy box. Everything else is left as it was,
 * which is why WorkspaceDb below doesn't offer it. A new table that belongs to
 * a workspace needs a line here and there.
 */
export function workspaceDb(workspaceId: string) {
  /** People, invites, team history and leads carry the workspace id, and a buy box's own id is its workspace's. */
  const owned = (key: "workspaceId" | "id") => ({ operation, args, query }: Call) => {
    const scoped = { ...(args as Args) };
    const mark = (row: unknown) => ({ ...(row as Args), [key]: workspaceId });
    // Linking a lead or a reset from the person's side would skip the check that it's one of ours.
    for (const row of [scoped.data, scoped.create, scoped.update].flat() as (Args | undefined)[]) {
      if (row?.assignedLeads || row?.passwordReset) throw new Error("Change that from its own side, not the person's");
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

  /** Activity and messages belong to a lead, and password resets to a person, so they follow its workspace. */
  const under = (parent: "lead" | "user") => ({ operation, args, query }: Call) => {
    const scoped = { ...(args as Args) };
    const parentId = `${parent}Id`;
    if (operation === "create") {
      // Connecting (rather than writing the id) fails if the lead or person isn't ours.
      const { [parentId]: id, ...data } = scoped.data as Args;
      scoped.data = { ...data, [parent]: { connect: { id, workspaceId } } };
    } else if (operation.startsWith("create") || operation === "upsert") {
      throw new Error(`${operation} under a ${parent} isn't limited to a workspace; use create`);
    } else {
      const moved = scoped.data as Args | undefined;
      if (moved?.[parent] || moved?.[parentId]) throw new Error(`This belongs to its ${parent} for good`);
      const { [parent]: filter, ...where } = (scoped.where ?? {}) as Args;
      scoped.where = { ...where, [parent]: filter ? { AND: [filter, { workspaceId }] } : { workspaceId } };
    }
    return query(scoped as never);
  };

  return prisma.$extends({
    name: "workspace",
    query: {
      user: { $allOperations: owned("workspaceId") },
      invite: { $allOperations: owned("workspaceId") },
      teamEvent: { $allOperations: owned("workspaceId") },
      passwordReset: { $allOperations: under("user") },
      lead: { $allOperations: owned("workspaceId") },
      buyBox: { $allOperations: owned("id") },
      activity: { $allOperations: under("lead") },
      message: { $allOperations: under("lead") },
    },
  });
}

/** Only the tables that are safe to use from a route. Suppressed VINs are shared by every workspace on purpose. */
export type WorkspaceDb = Pick<ReturnType<typeof workspaceDb>, "user" | "passwordReset" | "teamEvent" | "invite" | "lead" | "buyBox" | "activity" | "message" | "suppressedVin" | "$transaction">;
