import { beforeEach, expect, it, vi } from "vitest";
import type { AuthOptions } from "next-auth";

const findUnique = vi.fn();
vi.mock("@/lib/db/prisma", () => ({ prisma: { user: { findUnique: () => findUnique() } } }));
vi.mock("@/lib/db/workspaceDb", () => ({ workspaceDb: () => ({}) }));
// What NextAuth makes of a session check, minus the request it reads the cookie from: if the jwt callback throws, they're signed out.
vi.mock("next-auth", () => {
  const check = async ({ callbacks }: AuthOptions) => {
    try {
      await callbacks!.jwt!({ token: { sub: "ada", sessionVersion: 0 } } as never);
      return { user: { id: "ada", email: "ada@north.example", workspaceId: "north" } };
    } catch {
      return null;
    }
  };
  return {
    default: async (_request: unknown, _context: unknown, options: AuthOptions) => {
      const session = await check(options);
      return Response.json(session ?? {}, { headers: { "set-cookie": session ? "session=renewed" : "session=; Max-Age=0" } });
    },
    getServerSession: check,
  };
});

import { requireMember } from "@/lib/auth";
import { GET } from "./[...nextauth]/route";

const account = { role: "member", operator: false, sessionVersion: 0, workspaceId: "north", workspace: { kind: "team", expiresAt: null } };
const sessionCheck = async () => {
  const response: Response = await GET(new Request("http://test/api/auth/session") as never, { params: Promise.resolve({ nextauth: ["session"] }) });
  return { status: response.status, cookie: response.headers.get("set-cookie") };
};
const askRoute = async () => {
  const member = await requireMember();
  return "response" in member ? member.response.status : member.id;
};

beforeEach(() => void vi.clearAllMocks());

it("lets someone in while their session works, and clears the cookie once it's over", async () => {
  findUnique.mockResolvedValue(account);
  expect(await sessionCheck()).toEqual({ status: 200, cookie: "session=renewed" });
  expect(await askRoute()).toBe("ada");
  findUnique.mockResolvedValue({ ...account, sessionVersion: 1 });
  expect(await sessionCheck()).toEqual({ status: 200, cookie: "session=; Max-Age=0" });
  expect(await askRoute()).toBe(401);
});

it("lets nobody in when the check fails, but leaves them signed in", async () => {
  findUnique.mockRejectedValue(new Error("the database is busy"));
  expect(await sessionCheck()).toEqual({ status: 503, cookie: null });
  expect(await askRoute()).toBe(503);
});
