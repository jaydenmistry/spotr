import { describe, expect, it } from "vitest";
// CommonJS so prisma/seed.js can require it at container start.
import { passwordProblem } from "../../prisma/passwordPolicy.js";

const email = "jordan@spotrcars.com";

describe("passwordProblem", () => {
  it("accepts long, uncommon passwords", () => {
    expect(passwordProblem("violet-harbor-engine-41", email)).toBeNull();
    expect(passwordProblem("e2e-orchid-lantern-29", "e2e@spotr.test")).toBeNull();
  });

  it("rejects anything shorter than 12 characters, including the old public demo password", () => {
    expect(passwordProblem("password", email)).toMatch(/12 characters/);
    expect(passwordProblem("Tr0ub4dor&3", email)).toMatch(/12 characters/);
  });

  it("rejects common passwords padded with digits or symbols", () => {
    expect(passwordProblem("Password123456!", email)).toMatch(/common/);
    expect(passwordProblem("spotrcars2024", email)).toMatch(/common/);
    expect(passwordProblem("123456789012", email)).toMatch(/common/);
  });

  it("rejects passwords made mostly of common words, including the README placeholder", () => {
    expect(passwordProblem("passwordpassword", email)).toMatch(/common/);
    expect(passwordProblem("Admin-Admin-Admin!", email)).toMatch(/common/);
    expect(passwordProblem("qwerty-password-1", email)).toMatch(/common/);
    expect(passwordProblem("choose-a-long-unique-password", email)).toMatch(/common/);
  });

  it("rejects repetitive passwords and ones built from the email", () => {
    expect(passwordProblem("aaaaaaaaaaaab", email)).toMatch(/repetitive/);
    expect(passwordProblem("Jordan-is-the-admin", email)).toMatch(/before the @/);
  });
});
