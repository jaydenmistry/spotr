// @vitest-environment jsdom
//
// Focused reliability tests for the login page: both fields must start empty
// (no stale hardcoded prefill that drifts out of sync with the seeded
// ADMIN_PASSWORD), and the credential submit / error-handling flow must be
// preserved. Only next-auth and next/navigation are mocked.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderAfterEarlyInput } from "@/test/earlyInput";

const signIn = vi.fn();
const push = vi.fn();

vi.mock("next-auth/react", () => ({ signIn: (...args: unknown[]) => signIn(...args) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import LoginPage from "./page";

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/login");
});

describe("LoginPage reliability", () => {
  it("starts with empty email and password fields", () => {
    render(<LoginPage />);
    const email = screen.getByLabelText("Email") as HTMLInputElement;
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    expect(email.value).toBe("");
    expect(password.value).toBe("");
    expect(password.type).toBe("password");
  });

  it("does not ship any demo credentials in the rendered page", () => {
    const { container } = render(<LoginPage />);
    expect(container.querySelector('input[type="password"]')?.getAttribute("value") ?? "").toBe("");
    expect(container.textContent).not.toMatch(/demo@|·\s*password\b/i);
  });

  it("submits the typed credentials and routes to the dashboard on success", async () => {
    const user = userEvent.setup();
    signIn.mockResolvedValue({ error: null });
    render(<LoginPage />);

    await user.type(screen.getByLabelText("Email"), "buyer@example.com");
    await user.type(screen.getByLabelText("Password"), "s3cret-typed");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
    expect(signIn).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({ email: "buyer@example.com", password: "s3cret-typed", redirect: false })
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
  });

  it("signs in with what was filled in before the page was ready", async () => {
    signIn.mockResolvedValue({ error: null });
    renderAfterEarlyInput(<LoginPage />, (page) => {
      page.querySelector<HTMLInputElement>("[type=email]")!.value = "buyer@example.com";
      page.querySelector<HTMLInputElement>("[type=password]")!.value = "s3cret-early";
    });
    await userEvent.setup().click(screen.getByRole("button", { name: /sign in/i }));
    expect(signIn).toHaveBeenCalledWith("credentials", expect.objectContaining({ email: "buyer@example.com", password: "s3cret-early" }));
  });

  it("returns to the page that asked for sign-in", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/login?callbackUrl=%2Fdashboard%2Finventory");
    signIn.mockResolvedValue({ error: null });
    render(<LoginPage />);
    await user.type(screen.getByLabelText("Email"), "buyer@example.com");
    await user.type(screen.getByLabelText("Password"), "s3cret-typed");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/inventory"));
  });

  it("tells someone who just set a password that it's saved", () => {
    window.history.replaceState(null, "", "/login?saved");
    render(<LoginPage />);
    expect(screen.getByRole("status").textContent).toBe("Your new password is saved. Sign in with it.");
  });

  it("explains when there were too many attempts", async () => {
    const user = userEvent.setup();
    signIn.mockResolvedValue({ error: "TooManyAttempts" });
    render(<LoginPage />);
    await user.type(screen.getByLabelText("Email"), "buyer@example.com");
    await user.type(screen.getByLabelText("Password"), "right-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/too many/i));
  });

  it("shows an error and stays on the page when credentials are rejected", async () => {
    const user = userEvent.setup();
    (signIn as Mock).mockResolvedValue({ error: "CredentialsSignin" });
    render(<LoginPage />);

    await user.type(screen.getByLabelText("Email"), "buyer@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/don't match/i));
    expect(push).not.toHaveBeenCalled();
  });
});
