// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const signIn = vi.fn();
const session = vi.fn();
vi.mock("next-auth/react", () => ({ signIn: (...args: unknown[]) => signIn(...args), useSession: () => session() }));
vi.mock("axios", () => ({ default: { post: vi.fn(), isAxiosError: (error: { response?: unknown }) => Boolean(error?.response) } }));

import axios from "axios";
import InvitePage from "./page";

const post = axios.post as Mock;
const PASSWORD = "violet-harbor-engine-41";
const invite = { email: "dee@north.example", role: "member", invitedBy: "ada@north.example" };
const refusal = (status: number, error: string) => ({ response: { status, data: { error } } });
const assign = vi.fn();

/** Answers the page's two calls: what the invite is, then joining with it. */
function server({ open = () => Promise.resolve({ data: invite }), accept = () => Promise.resolve({ data: { email: invite.email } }) }: { open?: () => Promise<unknown>; accept?: () => Promise<unknown> } = {}) {
  post.mockImplementation((url: string) => (url.endsWith("/open") ? open() : accept()));
}

beforeEach(() => {
  vi.clearAllMocks();
  session.mockReturnValue({ data: null });
  signIn.mockResolvedValue({ ok: true });
  server();
  window.history.replaceState(null, "", "/invite#secret-token");
  // jsdom can't navigate, and its location can't be spied on, only replaced.
  vi.stubGlobal("location", Object.defineProperties({}, { hash: { get: () => document.location.hash }, assign: { value: assign } }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("InvitePage", () => {
  it("shows who invited them, sets a password and signs them in", async () => {
    render(<InvitePage />);
    expect(await screen.findByText("ada@north.example")).toBeTruthy();
    expect(screen.getByText("You'll join as a member. Members can claim and work any car, hand cars to a teammate, pull listings, and change the buy box.")).toBeTruthy();
    const email = screen.getByLabelText("Email") as HTMLInputElement;
    expect([email.value, email.readOnly]).toEqual(["dee@north.example", true]);

    await userEvent.type(screen.getByLabelText("New password"), PASSWORD);
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard/feed"));
    // The secret only ever travels in a request body.
    expect(post.mock.calls).toEqual([
      ["/api/invites/open", { token: "secret-token" }],
      ["/api/invites/accept", { token: "secret-token", password: PASSWORD }],
    ]);
    expect(signIn).toHaveBeenCalledWith("credentials", { email: "dee@north.example", password: PASSWORD, redirect: false });
  });

  it("explains a weak password before sending it, and the server's reason after", async () => {
    server({ accept: () => Promise.reject(refusal(400, "Your password is a common password.")) });
    render(<InvitePage />);
    const input = await screen.findByLabelText("New password");
    await userEvent.type(input, "short");
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    expect(screen.getByText("Your password must be at least 12 characters.").getAttribute("aria-live")).toBe("polite");
    expect(document.activeElement).toBe(input);
    expect(post).toHaveBeenCalledTimes(1);

    await userEvent.clear(input);
    await userEvent.type(input, PASSWORD);
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    await screen.findByText("Your password is a common password.");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(signIn).not.toHaveBeenCalled();
  });

  it("can show the password while they type it", async () => {
    render(<InvitePage />);
    const input = (await screen.findByLabelText("New password")) as HTMLInputElement;
    expect(input.type).toBe("password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(input.type).toBe("text");
    await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input.type).toBe("password");
  });

  it("says when a link is used up, and when part of it is missing", async () => {
    server({ open: () => Promise.reject(refusal(404, "This invite doesn't work anymore.")) });
    const { unmount } = render(<InvitePage />);
    expect((await screen.findByRole("alert")).textContent).toContain("This invite doesn't work anymore.");
    expect(screen.queryByLabelText("New password")).toBeNull();
    unmount();

    post.mockClear();
    window.history.replaceState(null, "", "/invite");
    render(<InvitePage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Copy the whole link");
    expect(post).not.toHaveBeenCalled();
  });

  it("lets them retry when the server couldn't be reached", async () => {
    const open = vi.fn().mockRejectedValueOnce(new Error("Network Error")).mockResolvedValue({ data: invite });
    server({ open });
    render(<InvitePage />);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(document.activeElement).toBe(await screen.findByLabelText("New password"));
  });

  it("points someone who already has an account to the login page", async () => {
    server({ accept: () => Promise.reject(refusal(409, "dee@north.example already has a Spotr account.")) });
    render(<InvitePage />);
    await userEvent.type(await screen.findByLabelText("New password"), PASSWORD);
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already has a Spotr account");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login");
  });

  it("goes to the login page if the new account can't sign in right away", async () => {
    signIn.mockResolvedValue({ ok: false, error: "TooManyAttempts" });
    render(<InvitePage />);
    await userEvent.type(await screen.findByLabelText("New password"), PASSWORD);
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login?saved"));
  });

  it("warns someone who's already signed in that this switches accounts", async () => {
    session.mockReturnValue({ data: { user: { email: "ada@north.example" } } });
    render(<InvitePage />);
    expect(await screen.findByText("You're signed in as ada@north.example. Joining signs you in as dee@north.example instead.")).toBeTruthy();
  });

  it("opens a second link pasted into the same tab", async () => {
    render(<InvitePage />);
    await screen.findByLabelText("New password");
    act(() => {
      window.history.replaceState(null, "", "/invite#another");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await waitFor(() => expect(post).toHaveBeenLastCalledWith("/api/invites/open", { token: "another" }));
  });
});
