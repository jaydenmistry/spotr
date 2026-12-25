import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

it("no route answers 502 or 504, which Cloudflare replaces with its own page", () => {
  const routes = fs.readdirSync(__dirname, { recursive: true }).map(String).filter((file) => file.endsWith("route.ts"));
  expect(routes.length).toBeGreaterThan(10);
  expect(routes.filter((file) => /status: 50[24]\b/.test(fs.readFileSync(path.join(__dirname, file), "utf8")))).toEqual([]);
});
