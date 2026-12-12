import { describe, expect, it } from "vitest";
import { afterLogin, loginErrorMessage, TOO_MANY_ATTEMPTS } from "./login";

describe("loginErrorMessage", () => {
  it("doesn't blame the password when the limit was hit", () => {
    expect(loginErrorMessage(TOO_MANY_ATTEMPTS)).toMatch(/too many/i);
    expect(loginErrorMessage("CredentialsSignin")).toMatch(/don't match/);
  });
});

describe("afterLogin", () => {
  it("returns to the page that asked for sign-in", () => {
    expect(afterLogin("/dashboard/inventory?page=2")).toBe("/dashboard/inventory?page=2");
    expect(afterLogin("/dashboard")).toBe("/dashboard");
  });

  it("never leaves the app", () => {
    for (const url of [null, "", "https://evil.example/dashboard", "//evil.example", "/\\evil.example", "/dashboard.evil.example", "/login", "/dashboard/../api/auth/signout", "/dashboard/%2e%2e/login", "http://[", "javascript:alert(1)"]) {
      expect(afterLogin(url)).toBe("/dashboard");
    }
  });
});
