import { describe, expect, it } from "vitest";
import { sortLeads, type LeadRecord } from "./vehicleAnalytics";

const car = { make: "Honda", model: "Accord", year: 2022, price: 24000, miles: 40000 };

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
