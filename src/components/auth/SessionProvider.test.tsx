// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useSession } from "next-auth/react";
import { SessionProvider } from "./SessionProvider";

const ada = { user: { email: "ada@north.example" }, expires: "2099-01-01T00:00:00Z" };
const fetchMock = vi.fn();
const answers = (body: unknown, status = 200) => fetchMock.mockImplementation(async () => Response.json(body, { status }));
const fails = (problem: () => Promise<Response>) => fetchMock.mockImplementation(problem);
const offline = () => Promise.reject(new TypeError("Failed to fetch"));

function Who() {
  const { status, data } = useSession();
  return <p>{data?.user?.email ?? status}</p>;
}
const open = async () => {
  render(<SessionProvider><Who /></SessionProvider>);
  await wait(0);
};
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const comeBack = async () => {
  document.dispatchEvent(new Event("visibilitychange"));
  await wait(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("knows who's signed in, and when they aren't anymore", async () => {
  answers(ada);
  await open();
  expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/session");
  expect(screen.getByText("ada@north.example")).toBeTruthy();
  answers({});
  await comeBack();
  expect(screen.getByText("unauthenticated")).toBeTruthy();
});

it.each([
  ["there's no connection", offline],
  ["the site is restarting", async () => new Response("<h1>Bad gateway</h1>", { status: 502 })],
  ["the database is busy", async () => Response.json({ error: "Try again" }, { status: 503 })],
  ["something else answers", async () => new Response("<h1>Sign in to the wifi</h1>")],
])("doesn't sign anyone out when %s, and asks again", async (_why, problem) => {
  answers(ada);
  await open();
  fails(problem);
  await comeBack();
  expect(screen.getByText("ada@north.example")).toBeTruthy();
  answers({});
  await wait(2000);
  expect(screen.getByText("unauthenticated")).toBeTruthy();
});

it("keeps loading when the first check fails, until one works", async () => {
  fails(offline);
  await open();
  expect(screen.getByText("loading")).toBeTruthy();
  answers(ada);
  await wait(2000);
  expect(screen.getByText("ada@north.example")).toBeTruthy();
});

it("asks less often the longer it's gone, and right away once it's back online", async () => {
  fails(offline);
  await open();
  await wait(60_000);
  const asked = fetchMock.mock.calls.length;
  expect(asked).toBeGreaterThan(2);
  expect(asked).toBeLessThan(8);
  answers(ada);
  window.dispatchEvent(new Event("online"));
  await wait(0);
  expect(screen.getByText("ada@north.example")).toBeTruthy();
  await wait(120_000);
  expect(fetchMock).toHaveBeenCalledTimes(asked + 1);
});

it("tells other tabs once when someone's signed in here, since that may be new", async () => {
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  answers({});
  await open();
  expect(setItem).not.toHaveBeenCalled();
  cleanup();
  answers(ada);
  await open();
  await comeBack();
  expect(setItem.mock.calls).toEqual([["nextauth.message", expect.stringContaining('"event":"session"')]]);
  setItem.mockRestore();
});

it("hears about it when someone signs out in another tab", async () => {
  answers(ada);
  await open();
  answers({});
  window.dispatchEvent(new StorageEvent("storage", { key: "nextauth.message", newValue: JSON.stringify({ event: "session", data: { trigger: "signout" } }) }));
  await wait(0);
  expect(screen.getByText("unauthenticated")).toBeTruthy();
});

it("believes the newest answer when an older one comes in late", async () => {
  answers(ada);
  await open();
  let late = (_answer: Response) => {};
  fails(() => new Promise((resolve) => (late = resolve)));
  await comeBack();
  answers({});
  await comeBack();
  late(Response.json(ada));
  await wait(0);
  expect(screen.getByText("unauthenticated")).toBeTruthy();
});
