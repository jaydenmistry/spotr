// prisma/seed.js runs on every start and is the only thing that decides who runs Spotr.
import { spawnSync } from "node:child_process";
import bcrypt from "bcryptjs";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

const database = await vi.hoisted(async () => (await import("@/test/database")).createTestDatabase());

import { prisma } from "@/lib/db/prisma";

const OWNER = "owner@spotr.test";
const seed = (ADMIN_PASSWORD: string, ADMIN_EMAIL = OWNER) => {
  const { status, stderr } = spawnSync(process.execPath, ["prisma/seed.js"], { env: { ...process.env, ADMIN_EMAIL, ADMIN_PASSWORD }, encoding: "utf8" });
  expect(status, stderr).toBe(0);
};
const accounts = async () => Object.fromEntries((await prisma.user.findMany()).map(({ email, role, operator, sessionVersion }) => [email, { role, operator, sessionVersion }]));

const STRONG = "violet-harbor-engine-41";
const boss = { email: "boss@dealer.example", password: "!", role: "admin", workspaceId: "default" };
const inviteFrom = (invitedBy: string) => prisma.invite.create({ data: { workspaceId: "default", email: `by-${invitedBy}`, tokenHash: invitedBy, invitedBy, expiresAt: new Date(Date.now() + 60_000) } });

const reset = (email: string, madeBy: string) => prisma.passwordReset.create({ data: { user: { connect: { email } }, tokenHash: `${email}-${madeBy}`, madeBy, expiresAt: new Date(Date.now() + 60_000) } });

beforeEach(async () => {
  await prisma.invite.deleteMany();
  await prisma.user.deleteMany();
  await prisma.user.create({ data: boss });
});
afterAll(async () => {
  await prisma.$disconnect();
  database.remove();
});

it("puts ADMIN_EMAIL in charge of Spotr, and nobody else", async () => {
  // An admin from before the two were separate, or a previous ADMIN_EMAIL.
  await prisma.user.update({ where: { email: boss.email }, data: { operator: true } });
  seed(STRONG);
  expect(await accounts()).toEqual({
    [OWNER]: { role: "admin", operator: true, sessionVersion: 0 },
    [boss.email]: { role: "admin", operator: false, sessionVersion: 0 },
  });
});

it("gives the rights back to an account that lost them, without signing it out", async () => {
  seed(STRONG);
  await prisma.user.update({ where: { email: OWNER }, data: { role: "member", operator: false } });
  seed(STRONG);
  expect((await accounts())[OWNER]).toEqual({ role: "admin", operator: true, sessionVersion: 0 });
});

it("puts nobody in charge without a good password, since anyone could have been invited with that address", async () => {
  await prisma.user.create({ data: { email: OWNER, password: "!", workspaceId: "default" } });
  seed("password1234");
  expect((await accounts())[OWNER]).toEqual({ role: "member", operator: false, sessionVersion: 0 });

  await prisma.workspace.create({ data: { id: "elsewhere" } });
  await prisma.user.update({ where: { email: OWNER }, data: { workspaceId: "elsewhere" } });
  seed(STRONG);
  expect((await accounts())[OWNER]).toEqual({ role: "member", operator: false, sessionVersion: 0 });
});

it("cancels the links the owner made along with a password that may have leaked", async () => {
  await prisma.user.create({ data: { email: OWNER, password: bcrypt.hashSync("password", 4), role: "admin", operator: true, workspaceId: "default" } });
  await inviteFrom(OWNER);
  await reset(boss.email, OWNER);
  await inviteFrom(boss.email);
  seed("password1234");
  expect((await accounts())[OWNER].sessionVersion).toBe(1);
  expect((await prisma.invite.findMany()).map(({ invitedBy }) => invitedBy)).toEqual([boss.email]);
  expect(await prisma.passwordReset.count()).toBe(0);

  await inviteFrom(OWNER);
  seed(STRONG);
  expect((await accounts())[OWNER].sessionVersion).toBe(2);
  expect(await prisma.invite.count({ where: { invitedBy: OWNER } })).toBe(0);
});

it("cancels a link into an account that's about to run Spotr", async () => {
  await prisma.user.create({ data: { email: OWNER, password: "!", workspaceId: "default" } });
  await reset(OWNER, boss.email);
  seed(STRONG);
  expect((await accounts())[OWNER]).toMatchObject({ operator: true });
  expect(await prisma.passwordReset.count()).toBe(0);

  // Even if it already had the right password.
  await reset(OWNER, boss.email);
  seed(STRONG);
  expect(await prisma.passwordReset.count()).toBe(0);
});
