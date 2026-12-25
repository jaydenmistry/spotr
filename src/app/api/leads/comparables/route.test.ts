import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
const rateLimit = vi.fn((_key: string) => true);
vi.mock("@/lib/rateLimit", () => ({ rateLimit: (key: string) => rateLimit(key), clientIp: () => "test-ip" }));
vi.mock("@/lib/db/workspaceDb", async () => {
  const { prisma } = await import("@/lib/db/prisma");
  return { workspaceDb: () => prisma };
});
vi.mock("@/lib/db/prisma", () => ({ prisma: { lead: { findUnique: vi.fn() } } }));

import axios from "axios";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/db/prisma";
import { GET } from "./route";

const lead = { id: "lead-1", vin: "1HGCV1F34MA000001", year: 2021, make: "Honda", model: "Accord", trim: "Sport", miles: 32000, searchZip: "30301" };
const listings = Array.from({ length: 12 }, (_, index) => ({ price: 24000 + index * 100, miles: 20000 + index * 2000, build: { year: 2020 + (index % 3), trim: "Sport" } }));
const look = () => GET(new Request("http://test/api/leads/comparables?leadId=lead-1"));
const get = vi.spyOn(axios, "get");

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MARKETCHECK_API_KEY", "secret-key");
  rateLimit.mockImplementation(() => true);
  (getServerSession as Mock).mockResolvedValue({ user: { id: "u1", email: "buyer@spotr.test", workspaceId: "w1" } });
  (prisma.lead.findUnique as Mock).mockResolvedValue(lead);
  get.mockResolvedValue({ data: { listings } });
});

describe("GET /api/leads/comparables", () => {
  it("prices a real car against recently listed ones, and tells everything not to keep the answer", async () => {
    const response = await look();
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.provider).toBe("Marketcheck");
    expect(body.estimate).toMatchObject({ count: 12, source: "similar cars (all Sport) that dealers stopped listing in the last 90 days" });
    expect(body.comparables).toHaveLength(12);
  });

  it("keeps a daily budget for the metered calls", async () => {
    rateLimit.mockImplementation((key) => key !== "comparables:provider");
    expect((await look()).status).toBe(429);
    expect(get).not.toHaveBeenCalled();
  });

  it("doesn't spend a call on a car it couldn't price", async () => {
    (prisma.lead.findUnique as Mock).mockResolvedValue({ ...lead, miles: null });
    expect((await look()).status).toBe(422);
    vi.stubEnv("MARKETCHECK_API_KEY", "");
    (prisma.lead.findUnique as Mock).mockResolvedValue(lead);
    expect((await look()).status).toBe(503);
    expect(get).not.toHaveBeenCalled();
  });

  it("never lets the API key out when the provider fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    get.mockRejectedValue(Object.assign(new Error("Request failed with status code 500"), { config: { params: { api_key: "secret-key" } } }));
    const response = await look();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret-key");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-key");
  });

  it("needs someone signed in", async () => {
    (getServerSession as Mock).mockResolvedValue(null);
    expect((await look()).status).toBe(401);
  });
});
