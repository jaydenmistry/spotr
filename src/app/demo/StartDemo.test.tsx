// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const signIn = vi.fn();
vi.mock("next-auth/react", async (importOriginal) => ({ ...(await importOriginal<typeof import("next-auth/react")>()), signIn: (...args: unknown[]) => signIn(...args) }));

import { StartDemo } from "./StartDemo";

const replace = vi.fn();
const session = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
beforeEach(() => {
  vi.clearAllMocks();
  signIn.mockResolvedValue({ ok: true });
  vi.stubGlobal("location", { replace });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("starts one for a stranger, and takes anyone signed in to their own dashboard", async () => {
  session({});
  render(<StartDemo />);
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard/feed"));
  expect(signIn).toHaveBeenCalledWith("demo", { redirect: false });

  vi.clearAllMocks();
  cleanup();
  session({ user: { email: "ada@north.example" } });
  render(<StartDemo />);
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard/feed"));
  expect(signIn).not.toHaveBeenCalled();
});

it("doesn't swap someone's session for a demo when it can't tell if they're signed in", async () => {
  session({ error: "Try again" }, 503);
  render(<StartDemo />);
  expect(await screen.findByText("The demo didn't start.")).toBeTruthy();
  expect(signIn).not.toHaveBeenCalled();
  session({ user: { email: "ada@north.example" } });
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard/feed"));
  expect(signIn).not.toHaveBeenCalled();
});
