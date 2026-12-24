import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";
import { findSimilarSold, mapMarketcheckListing } from "./marketcheck";

const fullListing = {
  vin: "WP0AB2A99KS123456",
  heading: "2019 Porsche 911 Carrera S",
  dist: 12.44,
  price: 118500,
  miles: 21800,
  source: "example-dealer.com",
  vdp_url: "https://example.com/listing",
  build: { year: 2019, make: "Porsche", model: "911", trim: "Carrera S" },
  dealer: { city: "Lawrenceville", state: "GA", name: "Example Motors" },
  media: { photo_links: ["https://example.com/a.jpg", "https://example.com/b.jpg"] },
};

describe("mapMarketcheckListing", () => {
  it("maps provider fields including trim", () => {
    const lead = mapMarketcheckListing(fullListing, "30043", 100);
    expect(lead.trim).toBe("Carrera S");
    expect(lead.vin).toBe(fullListing.vin);
    expect(lead.price).toBe(118500);
    expect(lead.distanceMiles).toBe(12.4);
    expect(lead.searchZip).toBe("30043");
    expect(lead.stage).toBe("New Leads");
  });

  it("keeps a missing price or mileage unknown instead of storing 0", () => {
    const lead = mapMarketcheckListing({ ...fullListing, price: undefined, miles: undefined }, "30043", 100);
    expect(lead.price).toBeNull();
    expect(lead.miles).toBeNull();
  });

  it("leaves trim null when the provider omits it", () => {
    const lead = mapMarketcheckListing({ ...fullListing, build: { year: 2019, make: "Porsche", model: "911" } }, "30043", 100);
    expect(lead.trim).toBeNull();
  });
});

describe("trim write-path integrity", () => {
  it("only the Marketcheck mapping writes Lead.trim inside src/", () => {
    const root = path.resolve(__dirname, "..");
    const files = fs
      .readdirSync(root, { recursive: true })
      .map(String)
      .filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith(".test.ts"));

    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(path.join(root, file), "utf8");
      // Scalar object-literal writes look like `trim: value`. Query filters
      // (`trim: { contains: ... }`), the optional type declaration
      // (`trim?:`), and String.prototype.trim() don't match.
      if (/\btrim:(?!\s*\{)/.test(content) && !file.endsWith("lib/marketcheck.ts")) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("findSimilarSold", () => {
  const car = { year: 2021, make: "Honda", model: "Accord", trim: "Sport", zip: "30043" };
  const sold = (trim: string, overrides: object = {}) => ({ price: 24000, miles: 30000, build: { year: 2021, make: "Honda", model: "Accord", trim }, ...overrides });
  const answer = (listings: object[]) => vi.spyOn(axios, "get").mockResolvedValue({ data: { listings } });

  it("makes one search near the car, a model year either side", async () => {
    const get = answer([]);
    await findSimilarSold("key", car);
    expect(get).toHaveBeenCalledOnce();
    expect(get.mock.calls[0][1]).toMatchObject({ params: { make: "Honda", model: "Accord", year_range: "2020-2022", zip: "30043", sold: true, rows: 50 } });
  });

  it("sticks to the same trim when there are enough of them", async () => {
    answer([...Array.from({ length: 10 }, () => sold("Sport")), sold("Touring", { price: 31000 })]);
    expect(await findSimilarSold("key", car)).toMatchObject({ sameTrim: true, cars: { length: 10 } });
    answer([...Array.from({ length: 9 }, () => sold("Sport")), sold("Touring")]);
    expect(await findSimilarSold("key", car)).toMatchObject({ sameTrim: false, cars: { length: 10 } });
  });

  it("skips listings without a price, mileage or year", async () => {
    answer([sold("Sport"), sold("Sport", { price: undefined }), sold("Sport", { miles: 0 }), sold("Sport", { build: undefined })]);
    expect((await findSimilarSold("key", car)).cars).toEqual([{ year: 2021, miles: 30000, price: 24000 }]);
  });
});
