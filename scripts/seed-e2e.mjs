// Deterministic data for the Playwright suite (tests/e2e). Refuses to run
// against anything but a throwaway e2e database: rows use E2E- VINs, which
// are NOT filtered from production lists the way SPOTR- fixtures are, so this
// must never touch a real database.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

// Only the throwaway file e2e-server.sh creates: file:./e2e.db (prisma/e2e.db).
const dbUrl = process.env.DATABASE_URL ?? "";
const dbFile = dbUrl.replace(/^file:/, "");
const isThrowawayDb = dbUrl.startsWith("file:") && /(^|\/)e2e\.db$/.test(dbFile) && !dbFile.startsWith("/app/data");
if (process.env.E2E !== "1" || !isThrowawayDb) {
  console.error("seed-e2e: refusing to run (needs E2E=1 and DATABASE_URL=file:./e2e.db).");
  process.exit(1);
}

const prisma = new PrismaClient();
const now = Date.now();
const daysAgo = (days) => new Date(now - days * 86_400_000);
const hoursFromNow = (hours) => new Date(now + hours * 3_600_000);

// Real photos, inlined so the suite never touches the network. The first five
// are the landing page's (credited in src/lib/photos.ts); the yellow 911 is
// CC0: "Porsche 911 Carrera S (992, 2023) (54719517951)" on Wikimedia Commons.
const photo = (file) => `data:image/webp;base64,${readFileSync(new URL(`../${file}`, import.meta.url)).toString("base64")}`;
const sitePhoto = (name) => photo(`public/photos/${name}-960.webp`);

const base = { workspaceId: "default", source: "marketcheck", searchZip: "30043", searchRadius: 100, sellerName: null };

const leads = [
  { vin: "E2E-0001", listingTitle: "2020 Porsche 911 Carrera S", year: 2020, make: "Porsche", model: "911 Carrera S", trim: "Carrera S", price: 121900, miles: 18400, distanceMiles: 12.4, city: "Lawrenceville", state: "GA", stage: "New Leads", photo_url: sitePhoto("porsche-911"), createdAt: daysAgo(0), nextAction: "Call seller about service records", nextActionAt: hoursFromNow(-1) },
  { vin: "E2E-0002", listingTitle: "2018 Toyota Tacoma TRD Sport", year: 2018, make: "Toyota", model: "Tacoma", trim: "TRD Sport", price: 31900, miles: 48700, distanceMiles: 28.3, city: "Duluth", state: "GA", stage: "Contacted", photo_url: sitePhoto("toyota-tacoma"), createdAt: daysAgo(2), watchedAt: daysAgo(1), nextAction: "Send offer range", nextActionAt: hoursFromNow(3) },
  { vin: "E2E-0003", listingTitle: "2021 Chevrolet Corvette Stingray", year: 2021, make: "Chevrolet", model: "Corvette", trim: "Stingray", price: 72900, miles: 21300, distanceMiles: 35.1, city: "Marietta", state: "GA", stage: "Appraisal", photo_url: sitePhoto("chevrolet-corvette"), createdAt: daysAgo(5) },
  { vin: "E2E-0004", listingTitle: "2013 Ferrari 458 Italia", year: 2013, make: "Ferrari", model: "458 Italia", price: 214900, miles: 15900, distanceMiles: 19.6, city: "Roswell", state: "GA", stage: "Offer Made", photo_url: sitePhoto("ferrari-458"), createdAt: daysAgo(8) },
  { vin: "E2E-0005", listingTitle: "2018 McLaren 720S", year: 2018, make: "McLaren", model: "720S", price: 219500, miles: null, distanceMiles: 41.0, city: "Alpharetta", state: "GA", stage: "New Leads", photo_url: sitePhoto("mclaren-720s"), createdAt: daysAgo(3) },
  { vin: "E2E-0006", listingTitle: "2023 Porsche 911 Carrera S", year: 2023, make: "Porsche", model: "911 Carrera S", trim: "Carrera S", price: 138500, miles: 9800, distanceMiles: 22.7, city: "Cumming", state: "GA", stage: "Acquired", photo_url: photo("tests/e2e/photos/porsche-911-yellow.webp"), createdAt: daysAgo(14) },
];

await prisma.activity.deleteMany({ where: { lead: { vin: { startsWith: "E2E-" } } } });
await prisma.lead.deleteMany({ where: { vin: { startsWith: "E2E-" } } });
for (const [index, lead] of leads.entries()) {
  await prisma.lead.create({ data: { ...base, ...lead, vdp_url: `https://example.com/e2e/${index + 1}` } });
}
// Two teammates who can't sign in ("!" isn't a password hash), one of them
// working a car, and two links the suite knows: /invite#e2e-invite and
// /reset#e2e-reset.
const person = (email, role) => ({ where: { email }, update: { role }, create: { email, role, password: "!", workspaceId: "default" } });
await prisma.user.upsert(person("casey@spotr.test", "admin"));
const { id: morgan } = await prisma.user.upsert(person("morgan@spotr.test", "member"));
await prisma.lead.updateMany({ where: { vin: "E2E-0003" }, data: { assignedToId: morgan } });
const hash = (token) => createHash("sha256").update(token).digest("hex");
await prisma.passwordReset.deleteMany({});
await prisma.passwordReset.create({ data: { userId: morgan, madeBy: "e2e@spotr.test", tokenHash: hash("e2e-reset"), expiresAt: hoursFromNow(24.4) } });
const invite = { role: "member", invitedBy: "e2e@spotr.test", tokenHash: hash("e2e-invite"), expiresAt: hoursFromNow(6 * 24 + 1) };
await prisma.invite.upsert({
  where: { workspaceId_email: { workspaceId: "default", email: "riley@spotr.test" } },
  update: invite,
  create: { workspaceId: "default", email: "riley@spotr.test", ...invite },
});

await prisma.accessRequest.deleteMany({});
await prisma.accessRequest.create({
  data: { name: "Dana Reyes", email: "dana@northside.example", dealership: "Northside Auto Group", role: "Used car manager", message: "We focus on late-model trucks and German sports cars." },
});
console.log(`seed-e2e: ${leads.length} leads, 2 teammates, 1 invite, 1 password reset, 1 access request.`);
await prisma.$disconnect();
