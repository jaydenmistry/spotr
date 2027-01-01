// @vitest-environment jsdom
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const push = vi.fn();
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/dashboard" }));
const session = vi.fn();
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => session() }));

import { DashboardShell } from "./DashboardShell";

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("says it's still trying when it takes long to find out who's signed in", async () => {
  session.mockReturnValue({ status: "loading", data: null });
  render(<DashboardShell>Cars</DashboardShell>);
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(screen.queryByText("Still trying to reach Spotr…")).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(4000));
  expect(screen.getByRole("status").textContent).toBe("Still trying to reach Spotr…");
  expect(push).not.toHaveBeenCalled();
});

it("starts over when someone else signs in, instead of showing them the last person's page", () => {
  const signedIn = (email: string) => session.mockReturnValue({ status: "authenticated", data: { user: { email } } });
  const mounted = vi.fn();
  function Page() {
    useEffect(mounted, []);
    return "Cars";
  }
  const page = <DashboardShell><Page /></DashboardShell>;
  signedIn("ada@north.example");
  const { rerender } = render(page);
  signedIn("ada@north.example");
  rerender(<DashboardShell><Page /></DashboardShell>);
  expect(mounted).toHaveBeenCalledTimes(1);
  signedIn("ben@south.example");
  rerender(<DashboardShell><Page /></DashboardShell>);
  expect(mounted).toHaveBeenCalledTimes(2);
  expect(screen.getAllByText("ben@south.example").length).toBeGreaterThan(0);
});

it("goes to the login page once someone is signed out", () => {
  session.mockReturnValue({ status: "unauthenticated", data: null });
  render(<DashboardShell>Cars</DashboardShell>);
  expect(screen.queryByText("Cars")).toBeNull();
  expect(push).toHaveBeenCalledWith("/login");
});
