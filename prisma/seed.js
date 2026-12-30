// Upserts the admin user from ADMIN_EMAIL / ADMIN_PASSWORD env vars.
// Runs at container startup (docker-entrypoint.sh) and via `npm run seed` locally.
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { passwordProblem } = require('./passwordPolicy');

const prisma = new PrismaClient();

// Passwords that were ever shown publicly (the old login page's demo hint).
// An owner's account still using one is locked on every start, whatever the env says.
const LEAKED_PASSWORDS = ['password'];

// The original dealership, which is also the one that runs Spotr.
const WORKSPACE_ID = 'default';

// What ADMIN_EMAIL's account always is: an admin of its own workspace, and the
// only one that runs Spotr. Nothing in the app can set or clear `operator`.
const OWNER = { role: 'admin', operator: true };

/**
 * A password that's locked or changed may have been known to someone else, who
 * could've made themselves a way back in: an invite, or a reset link for a
 * teammate. A link into this account itself would be one too.
 */
const cancelLinks = (email) => [
  prisma.invite.deleteMany({ where: { invitedBy: email } }),
  prisma.passwordReset.deleteMany({ where: { OR: [{ madeBy: email }, { user: { email } }] } }),
];

/**
 * Replaces the password of an owner's account using one of `passwords` with a
 * random hash and bumps sessionVersion, which also signs out its sessions. Only
 * owners are checked, because each one takes a while and a team can be large:
 * anyone who joined by invite had to pick a good password, and accounts from
 * before invites were checked on every start until then.
 */
async function lockOwnersUsing(passwords, email) {
  const owners = { OR: [{ operator: true }, ...(email ? [{ email }] : [])] };
  const users = await prisma.user.findMany({ where: owners, select: { id: true, email: true, password: true } });
  for (const user of users) {
    for (const candidate of passwords) {
      if (await bcrypt.compare(candidate, user.password)) {
        const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
        await prisma.$transaction([
          prisma.user.update({ where: { id: user.id }, data: { password: unusable, sessionVersion: { increment: 1 } } }),
          ...cancelLinks(user.email),
        ]);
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
  await lockOwnersUsing(problem ? [...LEAKED_PASSWORDS, password] : LEAKED_PASSWORDS, email);

  if (!email || !password) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set; skipping admin user seed.');
    return;
  }

  if (problem) {
    // Don't crash the container: the public site should stay up. Nobody new is
    // put in charge either, since only a good password proves whose account it is.
    console.error(`ADMIN_PASSWORD ${problem}. Nothing changed for ${email}.`);
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && existing.workspaceId !== WORKSPACE_ID) {
    console.error(`${email} already belongs to another dealership, so it can't run Spotr too. Set ADMIN_EMAIL to a different address.`);
    return;
  }

  if (existing && (await bcrypt.compare(password, existing.password))) {
    await prisma.$transaction([
      prisma.user.update({ where: { email }, data: OWNER }),
      // Nobody gets into the account that runs Spotr with a link, even one from before it did.
      prisma.passwordReset.deleteMany({ where: { user: { email } } }),
    ]);
    console.log(`Admin user ${email} already up to date.`);
  } else {
    const hashed = await bcrypt.hash(password, 12);
    await prisma.workspace.upsert({ where: { id: WORKSPACE_ID }, update: {}, create: { id: WORKSPACE_ID } });
    await prisma.$transaction([
      prisma.user.upsert({
        where: { email },
        // A new password signs out every existing session for this account.
        update: { password: hashed, ...OWNER, sessionVersion: { increment: 1 } },
        create: { email, password: hashed, ...OWNER, workspaceId: WORKSPACE_ID },
      }),
      ...cancelLinks(email),
    ]);
    console.log(`Admin user ${email} ${existing ? 'updated' : 'created'}.`);
  }

  // Whoever ADMIN_EMAIL used to be is a normal admin of their dealership now.
  await prisma.user.updateMany({ where: { operator: true, email: { not: email } }, data: { operator: false } });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
