import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { getServerSession } from "next-auth";
import { encode, type JWT } from "next-auth/jwt";

const findUnique = vi.fn();
vi.mock("@/lib/db/prisma", () => ({
  prisma: { user: { findUnique: (...args: unknown[]) => findUnique(...args) } },
}));

import { authOptions, checkSession } from "./auth";

const jwt = (token: JWT, user?: { id: string; role?: "admin" | "member"; operator?: boolean; sessionVersion?: number }) =>
  authOptions.callbacks!.jwt!({ token, user, account: null } as any);

// `void`, because Vitest would call a returned mock again as cleanup.
beforeEach(() => void findUnique.mockReset());

describe("sign-in", () => {
  const signIn = (email: string, password: string) =>
    (authOptions.providers[0] as any).options.authorize({ email, password }, { headers: { "x-forwarded-for": "203.0.113.50" } });

  it("checks a password even when the email has no account", async () => {
    const compare = vi.spyOn(bcrypt, "compare");
    findUnique.mockResolvedValue(null);
    await expect(signIn("nobody@example.com", "no account")).resolves.toBeNull();
    expect(compare).toHaveBeenCalledOnce();
  });

  it("accepts the right password and rejects the wrong one", async () => {
    findUnique.mockResolvedValue({ id: "u1", email: "buyer@example.com", password: bcrypt.hashSync("right-one", 4), role: "member", sessionVersion: 0 });
    await expect(signIn("Buyer@Example.com ", "right-one")).resolves.toMatchObject({ id: "u1", role: "member" });
    expect(findUnique).toHaveBeenCalledWith({ where: { email: "buyer@example.com" } });
    await expect(signIn("buyer@example.com", "wrong-one")).resolves.toBeNull();
  });
});

describe("jwt callback", () => {
  it("stamps role, operator and sessionVersion at sign-in without a lookup", async () => {
    const token = await jwt({ sub: "u1" }, { id: "u1", role: "admin", operator: true, sessionVersion: 3 });
    expect(token).toMatchObject({ role: "admin", operator: true, sessionVersion: 3 });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("refreshes the role and operator flag from the database on later checks", async () => {
    findUnique.mockResolvedValue({ role: "member", operator: false, sessionVersion: 3, workspaceId: "w1", workspace: { kind: "team", expiresAt: null } });
    const token = await jwt({ sub: "u1", role: "admin", operator: true, sessionVersion: 3 });
    expect(findUnique).toHaveBeenCalledWith({ where: { id: "u1" }, select: { role: true, operator: true, sessionVersion: true, workspaceId: true, workspace: { select: { kind: true, expiresAt: true } } } });
    expect(token).toMatchObject({ role: "member", operator: false });
  });

  it("signs a demo visitor out once their workspace expires", async () => {
    const demo = (expiresAt: Date) => ({ role: "member", sessionVersion: 0, workspaceId: "d1", workspace: { kind: "demo", expiresAt } });
    findUnique.mockResolvedValue(demo(new Date(Date.now() + 60_000)));
    expect(await jwt({ sub: "v1", sessionVersion: 0 })).toMatchObject({ demo: true, workspaceId: "d1" });
    findUnique.mockResolvedValue(demo(new Date(Date.now() - 1)));
    await expect(jwt({ sub: "v1", sessionVersion: 0 })).rejects.toThrow(/revoked/);
  });

  it("revokes sessions after a password change or lockout", async () => {
    findUnique.mockResolvedValue({ role: "admin", sessionVersion: 4, workspaceId: "w1", workspace: { kind: "team", expiresAt: null } });
    await expect(jwt({ sub: "u1", role: "admin", sessionVersion: 3 })).rejects.toThrow(/revoked/);
  });

  it("revokes tokens issued before sessionVersion existed, and deleted accounts", async () => {
    findUnique.mockResolvedValue({ role: "admin", sessionVersion: 0, workspaceId: "w1", workspace: { kind: "team", expiresAt: null } });
    await expect(jwt({ sub: "u1", email: "a@b.co" })).rejects.toThrow(/revoked/);
    findUnique.mockResolvedValue(null);
    await expect(jwt({ sub: "gone", sessionVersion: 0 })).rejects.toThrow(/revoked/);
  });
});

describe("a session check", () => {
  /** Runs NextAuth's own code on a signed-in cookie, and says what it does with that cookie. */
  const check = async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const secret = "test-secret";
    const cookie = await encode({ secret, token: { sub: "u1", email: "buyer@example.com", sessionVersion: 0 } });
    const setHeader = vi.fn();
    const request = { headers: {}, cookies: { "next-auth.session-token": cookie } } as any;
    const { result, failed } = await checkSession((options) => getServerSession(request, { getHeader: () => undefined, setHeader } as any, { ...options, secret }));
    return { user: result?.user?.id, failed, clearsCookie: /session-token=;/.test(String(setHeader.mock.calls)) };
  };

  it("knows who's signed in, and whose session is over", async () => {
    const account = { role: "member", operator: false, sessionVersion: 0, workspaceId: "w1", workspace: { kind: "team", expiresAt: null } };
    findUnique.mockResolvedValue(account);
    expect(await check()).toEqual({ user: "u1", failed: false, clearsCookie: false });
    findUnique.mockResolvedValue({ ...account, sessionVersion: 1 });
    expect(await check()).toEqual({ user: undefined, failed: false, clearsCookie: true });
  });

  it("says so when it failed, which NextAuth takes for signed out", async () => {
    findUnique.mockRejectedValue(new Error("Operations timed out: the database is busy"));
    expect(await check()).toEqual({ user: undefined, failed: true, clearsCookie: true });
  });
});
