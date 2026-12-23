import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * An empty SQLite database with every migration applied, for tests that need
 * the real thing. Prisma reads DATABASE_URL when it's first imported, so call
 * this inside vi.hoisted().
 */
export function createTestDatabase() {
  const dir = mkdtempSync(path.join(tmpdir(), "spotr-test-"));
  process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
  execFileSync(process.execPath, ["prisma/migrate.js"], { stdio: "ignore" });
  return { remove: () => rmSync(dir, { recursive: true, force: true }) };
}
