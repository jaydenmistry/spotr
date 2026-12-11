import { describe, expect, it } from "vitest";
import { getVehicleAnalytics, hasVinAndLink, sortLeads, type LeadRecord } from "./vehicleAnalytics";

const NOW = new Date("2026-07-14T12:00:00Z");
const car = { make: "Honda", model: "Accord", year: 2022, price: 24000, miles: 40000 };

describe("projected movement", () => {
  it("calls a car flat when the formula has nothing to say about it", () => {
    const analytics = getVehicleAnalytics(car, NOW);
    expect(analytics.projectedChangePercent).toBe(0);
    expect(analytics.movement).toBe("Flat");
  });

  it("follows the percentage even without an asking price", () => {
    const worn = getVehicleAnalytics({ ...car, miles: 120000, price: null }, NOW);
    expect(worn.projectedChangeDollars).toBe(0);
    expect(worn.movement).toBe("Depreciating");
  });
});

describe("sortLeads", () => {
  const lead = (id: string, fields: Partial<LeadRecord>) => ({ id, createdAt: "2026-07-01T00:00:00Z", ...car, ...fields }) as LeadRecord;
  const order = (leads: LeadRecord[], by: Parameters<typeof sortLeads>[1]) => sortLeads(leads, by).map(({ id }) => id);

  it("puts cars with no mileage last, not first", () => {
    const leads = [lead("unknown", { miles: null }), lead("high", { miles: 90000 }), lead("low", { miles: 5000 })];
    expect(order(leads, "Mileage (Low to High)")).toEqual(["low", "high", "unknown"]);
  });

  it("puts cars with no price last in either direction", () => {
    const leads = [lead("unknown", { price: null }), lead("dear", { price: 60000 }), lead("cheap", { price: 9000 })];
    expect(order(leads, "Price (Low to High)")).toEqual(["cheap", "dear", "unknown"]);
    expect(order(leads, "Price (High to Low)")).toEqual(["dear", "cheap", "unknown"]);
  });
});

describe("hasVinAndLink", () => {
  it("needs a real VIN and a real listing link", () => {
    expect(hasVinAndLink({ vin: "WP0AB2A99KS123456", vdp_url: "https://dealer.example/1" })).toBe(true);
    expect(hasVinAndLink({ vin: "WP0AB2A99KS123456", vdp_url: "#" })).toBe(false);
    expect(hasVinAndLink({ vin: "SPOTR-FEED-0001", vdp_url: "https://dealer.example/1" })).toBe(false);
    expect(hasVinAndLink({ vin: null, vdp_url: "https://dealer.example/1" })).toBe(false);
  });
});
