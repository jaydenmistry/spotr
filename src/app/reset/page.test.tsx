// @vitest-environment jsdom
// The form itself is shared with invites and covered by their tests.
import { afterEach, beforeEach, expect, it, vi, type Mock } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const signIn = vi.fn();
const session = vi.fn();
vi.mock("next-auth/react", () => ({ signIn: (...args: unknown[]) => signIn(...args), useSession: () => session() }));
vi.mock("axios", () => ({ default: { post: vi.fn(), isAxiosError: (error: { response?: unknown }) => Boolean(error?.response) } }));

import axios from "axios";
import ResetPage from "./page";

const post = axios.post as Mock;
const PASSWORD = "violet-harbor-engine-41";
const assign = vi.fn();
const answer = (linksMade: number) => post.mockResolvedValue({ data: { email: "cam@north.example", madeBy: "ada@north.example", linksMade } });

beforeEach(() => {
  vi.clearAllMocks();
  signIn.mockResolvedValue({ ok: true });
  session.mockReturnValue({ data: null });
  answer(0);
  window.history.replaceState(null, "", "/reset#secret-token");
  vi.stubGlobal("location", Object.defineProperties({}, { hash: { get: () => document.location.hash }, assign: { value: assign } }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("says who made the link, saves the new password and signs them in", async () => {
  render(<ResetPage />);
  expect(await screen.findByText("ada@north.example")).toBeTruthy();
  expect(screen.getByText("This signs you out everywhere else.")).toBeTruthy();
  await userEvent.type(screen.getByLabelText("New password"), PASSWORD);
  await userEvent.click(screen.getByRole("button", { name: "Save and sign in" }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard/feed"));
  expect(post.mock.calls).toEqual([
    ["/api/resets/open", { token: "secret-token" }],
    ["/api/resets/accept", { token: "secret-token", password: PASSWORD }],
  ]);
  expect(signIn).toHaveBeenCalledWith("credentials", { email: "cam@north.example", password: PASSWORD, redirect: false });
});

it("warns an admin whose own links stop working with it", async () => {
  answer(2);
  render(<ResetPage />);
  expect(await screen.findByText("This signs you out everywhere else. 2 links you made for someone else will stop working too.")).toBeTruthy();
});

it("warns an admin who opens the link they made to check it", async () => {
  session.mockReturnValue({ data: { user: { email: "ada@north.example" } } });
  const { unmount } = render(<ResetPage />);
  expect(await screen.findByText("You're signed in as ada@north.example. Saving changes cam@north.example's password and signs you in as them.")).toBeTruthy();
  unmount();
  session.mockReturnValue({ data: { user: { email: "cam@north.example" } } });
  render(<ResetPage />);
  expect(await screen.findByText("This signs you out everywhere else.")).toBeTruthy();
});

it("says what to do about a link that doesn't work", async () => {
  post.mockRejectedValue({ response: { status: 404, data: { error: "This link doesn't work anymore." } } });
  render(<ResetPage />);
  expect((await screen.findByRole("alert")).textContent).toBe("Ask for a new linkThis link doesn't work anymore.");
  expect(screen.getByRole("link", { name: "Go to sign in" }).getAttribute("href")).toBe("/login");
});
