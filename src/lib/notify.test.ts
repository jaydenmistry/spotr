import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rateLimit = vi.fn(() => true);
vi.mock("@/lib/rateLimit", () => ({ rateLimit: () => rateLimit() }));

import { notifyAccessRequest } from "./notify";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("notifyAccessRequest", () => {
  it("does nothing until it's configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("ACCESS_REQUEST_EMAIL", "owner@example.com");
    await notifyAccessRequest();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("emails the configured address with a link and no prospect details", async () => {
    vi.stubEnv("RESEND_API_KEY", "key");
    vi.stubEnv("ACCESS_REQUEST_EMAIL", "owner@example.com");
    await notifyAccessRequest();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    const email = JSON.parse(init.body);
    expect(email.to).toEqual(["owner@example.com"]);
    expect(email.text).toContain("/dashboard/requests");
  });

  it("reports a rejected email so it shows up in the log", async () => {
    vi.stubEnv("RESEND_API_KEY", "key");
    vi.stubEnv("ACCESS_REQUEST_EMAIL", "owner@example.com");
    fetchMock.mockResolvedValue(new Response("{}", { status: 403 }));
    await expect(notifyAccessRequest()).rejects.toThrow("403");
  });

  it("stops emailing when requests flood in", async () => {
    vi.stubEnv("RESEND_API_KEY", "key");
    vi.stubEnv("ACCESS_REQUEST_EMAIL", "owner@example.com");
    rateLimit.mockReturnValueOnce(false);
    await notifyAccessRequest();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
