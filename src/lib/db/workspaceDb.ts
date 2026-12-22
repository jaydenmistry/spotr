import { prisma } from "@/lib/db/prisma";

type Args = Record<string, unknown>;
type Call = { operation: string; args: unknown; query: (args: never) => Promise<unknown> };

/**
 * Prisma, limited to one workspace. Routes get this instead of the plain
 * client, so they can't reach another dealership's data by leaving out a
 * filter: a lead id from somewhere else simply doesn't exist here.
 *
 * Suppressed VINs and access requests aren't owned by a workspace, so those
 * tables behave as usual.
 */
export function workspaceDb(workspaceId: string) {
  /** Leads carry the workspace id, and a buy box's own id is its workspace's. */
  const owned = (key: "workspaceId" | "id") => ({ operation, args, query }: Call) => {
    const scoped = { ...(args as Args) };
    const mark = (row: unknown) => ({ ...(row as Args), [key]: workspaceId });
    if (operation.startsWith("create")) {
      scoped.data = Array.isArray(scoped.data) ? scoped.data.map(mark) : mark(scoped.data);
    } else {
      scoped.where = mark(scoped.where);
      if (operation === "upsert") scoped.create = mark(scoped.create);
    }
    return query(scoped as never);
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
      scoped.where = { AND: [scoped.where ?? {}, { lead: { workspaceId } }] };
    }
    return query(scoped as never);
  };

  return prisma.$extends({
    name: "workspace",
    query: {
      lead: { $allOperations: owned("workspaceId") },
      buyBox: { $allOperations: owned("id") },
      activity: { $allOperations: underLead },
      message: { $allOperations: underLead },
    },
  });
}

export type WorkspaceDb = ReturnType<typeof workspaceDb>;
