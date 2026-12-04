import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.hoisted(() => {
  process.env.MARKETCHECK_API_KEY = "test-key";
});
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/rateLimit", () => ({ rateLimit: vi.fn(() => true), clientIp: () => "test-ip" }));
vi.mock("axios", async (importOriginal) => {
  const actual = await importOriginal<typeof import("axios")>();
  return { default: { ...actual.default, get: vi.fn() } };
});
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    lead: { findMany: vi.fn(), create: vi.fn((args: unknown) => args), updateMany: vi.fn((args: unknown) => args) },
    suppressedVin: { findMany: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  },
}));

import axios from "axios";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/db/prisma";
import { POST } from "./route";

const listing = (vin: string, overrides: { price?: number; miles?: number } = {}) => ({
  vin,
  price: 20000,
  miles: 40000,
  vdp_url: `https://dealer.example/${vin}`,
  media: { photo_links: [`https://img.example/${vin}.jpg`] },
  build: { year: 2020, make: "Honda", model: "Civic" },
  ...overrides,
});

function pull() {
  return POST(
    new Request("http://test/api/leads/fetch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ limit: 100 }),
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (getServerSession as Mock).mockResolvedValue({ user: { id: "u1", email: "buyer@spotr.test" } });
  (axios.get as Mock).mockResolvedValue({
    data: { num_found: 3, listings: [listing("NEW1"), listing("dupe1"), listing("optout1")] },
  });
  (prisma.lead.findMany as Mock).mockResolvedValue([{ vin: "dupe1", price: 20000, miles: 40000 }]);
  (prisma.suppressedVin.findMany as Mock).mockResolvedValue([{ vin: "OPTOUT1" }]);
});

describe("POST /api/leads/fetch", () => {
  it("rejects unauthenticated requests", async () => {
    (getServerSession as Mock).mockResolvedValue(null);
    const res = await pull();
    expect(res.status).toBe(401);
    expect(axios.get).not.toHaveBeenCalled();
  });

  it("skips VINs already in Spotr and suppressed VINs in any casing", async () => {
    const res = await pull();
    expect(res.status).toBe(200);
    expect((await res.json()).count).toBe(1);

    expect(prisma.suppressedVin.findMany).toHaveBeenCalledWith({
      where: { vin: { in: ["NEW1", "OPTOUT1"] } },
      select: { vin: true },
    });
    const created = (prisma.lead.create as Mock).mock.calls.map(([args]) => args.data.vin);
    expect(created).toEqual(["NEW1"]);
    expect(prisma.lead.updateMany).not.toHaveBeenCalled();
  });

  it("updates the price of a car it already has, unless the deal is closed", async () => {
    (axios.get as Mock).mockResolvedValue({ data: { num_found: 1, listings: [listing("dupe1", { price: 18500 })] } });
    const body = await (await pull()).json();
    expect(body).toMatchObject({ count: 0, updated: 1 });
    expect(body.message).toContain("updated 1 you already had");
    expect(prisma.lead.create).not.toHaveBeenCalled();
    expect(prisma.lead.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { vin: "dupe1", stage: { notIn: ["Acquired", "Lost"] } },
      data: { price: 18500 },
    });
  });

  it("never replaces a known price or mileage with a missing one", async () => {
    (axios.get as Mock).mockResolvedValue({ data: { num_found: 1, listings: [listing("dupe1", { price: undefined, miles: undefined })] } });
    expect(await (await pull()).json()).toMatchObject({ count: 0, updated: 0 });
    expect(prisma.lead.updateMany).not.toHaveBeenCalled();
  });
});
