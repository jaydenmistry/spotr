// Upserts the admin user from ADMIN_EMAIL / ADMIN_PASSWORD env vars.
// Runs at container startup (docker-entrypoint.sh) and via `npm run seed` locally.
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { passwordProblem } = require('./passwordPolicy');

const prisma = new PrismaClient();

// Passwords that were ever shown publicly (the old login page's demo hint).
// Any account still using one is locked on every start, whatever the env says.
const LEAKED_PASSWORDS = ['password'];

// The workspace every account belonged to before there were others. Demo
// visitors' accounts have no usable password and aren't this script's business.
const WORKSPACE_ID = 'default';
const TEAM_ACCOUNTS = { workspace: { kind: 'team' } };

// What ADMIN_EMAIL's account always is: an admin of its own workspace, and the
// one that runs Spotr. This script is the only thing that ever sets `operator`.
const OWNER = { role: 'admin', operator: true };
const isOwner = (user) => user.role === OWNER.role && user.operator;

/**
 * Replaces the password of any account using one of `passwords` with a random
 * hash and bumps sessionVersion, which also signs out its existing sessions.
 */
async function lockAccountsUsing(passwords) {
  const users = await prisma.user.findMany({ where: TEAM_ACCOUNTS, select: { id: true, email: true, password: true } });
  for (const user of users) {
    for (const candidate of passwords) {
      if (await bcrypt.compare(candidate, user.password)) {
        const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
        await prisma.user.update({
          where: { id: user.id },
          data: { password: unusable, sessionVersion: { increment: 1 } },
        });
        console.error(`Locked ${user.email}: it used a weak or publicly shown password. Set a strong ADMIN_PASSWORD (12+ characters, not a common password) and restart to sign in.`);
        break;
      }
    }
  }
}

async function main() {
  const email = process.env.ADMIN_EMAIL?.toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;
  const problem = password ? passwordProblem(password, email) : null;

  // Runs before anything else so a missing or weak env can't skip it.
  await lockAccountsUsing(problem ? [...LEAKED_PASSWORDS, password] : LEAKED_PASSWORDS);

  if (!email || !password) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set; skipping admin user seed.');
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });

  if (problem) {
    // Don't crash the container: the public site should stay up. The account
    // was locked above if it was on this password.
    console.error(`ADMIN_PASSWORD ${problem}. Admin password not updated.`);
    // ADMIN_EMAIL is the trust root for who runs Spotr, independent of the password.
    if (existing && !isOwner(existing)) {
      await prisma.user.update({ where: { email }, data: OWNER });
      console.log(`${email} set to admin.`);
    }
    return;
  }

  if (existing && (await bcrypt.compare(password, existing.password))) {
    if (!isOwner(existing)) {
      await prisma.user.update({ where: { email }, data: OWNER });
      console.log(`${email} set to admin.`);
    } else {
      console.log(`Admin user ${email} already up to date.`);
    }
    return;
  }

  const hashed = await bcrypt.hash(password, 12);
  await prisma.workspace.upsert({ where: { id: WORKSPACE_ID }, update: {}, create: { id: WORKSPACE_ID } });
  await prisma.user.upsert({
    where: { email },
    // A new password signs out every existing session for this account.
    update: { password: hashed, ...OWNER, sessionVersion: { increment: 1 } },
    create: { email, password: hashed, ...OWNER, workspaceId: WORKSPACE_ID },
  });
  console.log(`Admin user ${email} ${existing ? 'updated' : 'created'}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
