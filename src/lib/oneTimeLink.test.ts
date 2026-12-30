import { describe, expect, it } from "vitest";
import { expiresLabel, newPasswordError, oneTimeLink, tokenFromHash } from "./oneTimeLink";

it("keeps the token in the part of a link that browsers don't send", () => {
  const link = oneTimeLink("https://spotrcars.com", "reset", "secret_token-1");
  expect(new URL(link).hash).toBe("#secret_token-1");
  expect(link.replace(new URL(link).hash, "")).toBe("https://spotrcars.com/reset");
  expect(tokenFromHash(new URL(link).hash)).toBe("secret_token-1");
  expect(tokenFromHash("")).toBe("");
});

it("says how long a link has left, in hours once it's close", () => {
  const now = new Date("2026-12-30T12:00:00Z");
  const inHours = (hours: number) => expiresLabel(new Date(now.getTime() + hours * 3_600_000), now);
  expect([168, 142, 37, 36, 24, 1.4, 0.2].map(inHours)).toEqual(["in 7 days", "in 6 days", "in 2 days", "in 36 hours", "in 24 hours", "in 1 hour", "in 1 hour"]);
});

describe("newPasswordError", () => {
  it("explains a weak password, and one bcrypt would cut short", () => {
    expect(newPasswordError("short", "cam@north.example")).toBe("Your password must be at least 12 characters.");
    expect(newPasswordError(`violet-harbor-${"é".repeat(30)}`, "cam@north.example")).toMatch(/72 characters or fewer/);
    expect(newPasswordError("violet-harbor-engine-41", "cam@north.example")).toBeNull();
  });
});
