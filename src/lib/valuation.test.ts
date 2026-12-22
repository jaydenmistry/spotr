import { describe, expect, it } from "vitest";
import { MIN_COMPARABLES, valueFromComparables, type Comparable } from "./valuation";
import { randomNumbers, simulateSimilarCars } from "./simulatedMarket";
import { getVehicleAnalytics } from "./vehicleAnalytics";

const estimate = (car: { year: number | null; miles: number | null }, comps: Comparable[]) => valueFromComparables(car, comps, "test cars")?.estimate ?? null;

/** Cars that lose exactly 1% per thousand miles and 10% per model year. */
const tidy = (year: number, miles: number): Comparable => ({ year, miles, price: 40000 * Math.exp(-0.00001 * miles - 0.1 * (2022 - year)) });
const TIDY = [2020, 2021, 2022].flatMap((year) => [10000, 25000, 40000, 55000].map((miles) => tidy(year, miles)));

describe("valueFromComparables", () => {
  it("moves similar cars to this car's year and mileage", () => {
    const car = { year: 2021, miles: 32000 };
    const result = estimate(car, TIDY)!;
    expect(result.mid / tidy(car.year, car.miles).price).toBeCloseTo(1, 2);
    expect(result.count).toBe(12);
  });

  it("doesn't care what the car itself is asking", () => {
    // The old estimate was the asking price times a constant, so it always agreed with the seller.
    expect(estimate({ year: 2021, miles: 32000 }, TIDY)).toEqual(estimate({ year: 2021, miles: 32000 }, [...TIDY].reverse()));
  });

  it("isn't thrown off by a salvage title or a typo", () => {
    const clean = estimate({ year: 2021, miles: 32000 }, TIDY)!;
    const messy = estimate({ year: 2021, miles: 32000 }, [...TIDY, { year: 2021, miles: 30000, price: 9000 }, { year: 2021, miles: 31000, price: 310000 }])!;
    expect(messy.count).toBe(12);
    expect(messy.mid / clean.mid).toBeCloseTo(1, 1);
  });

  it("reports exactly the cars it used", () => {
    const typo = { year: 2021, miles: 31000, price: 310000 };
    const { used, estimate: result } = valueFromComparables({ year: 2021, miles: 32000 }, [...TIDY, typo], "test cars")!;
    expect(used).toHaveLength(result.count);
    expect(used).not.toContain(typo);
  });

  it("never says that more miles are worth more", () => {
    const odd = [10000, 20000, 30000, 40000, 50000, 60000].map((miles) => ({ year: 2021, miles, price: 20000 + miles / 10 }));
    expect(estimate({ year: 2021, miles: 90000 }, odd)!.mid).toBeLessThanOrEqual(estimate({ year: 2021, miles: 10000 }, odd)!.mid);
  });

  it("declines to guess from too few cars, or without a year and mileage", () => {
    expect(estimate({ year: 2021, miles: 32000 }, TIDY.slice(0, MIN_COMPARABLES - 1))).toBeNull();
    expect(estimate({ year: null, miles: 32000 }, TIDY)).toBeNull();
    expect(estimate({ year: 2021, miles: null }, TIDY)).toBeNull();
    expect(estimate({ year: 2021, miles: 32000 }, TIDY.map((comp) => ({ ...comp, price: 0 })))).toBeNull();
  });
});

// ── How good is it? ─────────────────────────────────────────────────────────
// Every car on the simulated market has a known true worth, so accuracy can be
// measured instead of claimed. This says how the method holds up against messy
// listings, not how real prices behave.

function simulateMarket(cars: number, similarPerCar: number, seed = 7) {
  const { normal, between } = randomNumbers(seed);
  return Array.from({ length: cars }, (_, index) => {
    const car = { year: Math.round(between(2014, 2023)), miles: Math.round(between(5000, 90000)), worth: between(12000, 130000) };
    // One in ten is a real bargain: 12 to 22% under what it's worth.
    const bargain = index % 10 === 0;
    const asking = Math.round(car.worth * (bargain ? between(0.78, 0.88) : Math.exp(0.03 + 0.05 * normal())));
    return { ...car, asking, bargain, comparables: simulateSimilarCars(car, { count: similarPerCar, seed: seed * 10_000 + index, yearlyLoss: between(0.06, 0.15) }) };
  });
}

/** A car looks like a bargain when it asks at least 10% less than its estimate. */
const looksCheap = (asking: number, value: number) => asking <= value * 0.9;

function score(flags: { flagged: boolean; bargain: boolean }[]) {
  const found = flags.filter(({ flagged, bargain }) => flagged && bargain).length;
  return { found, bargains: flags.filter(({ bargain }) => bargain).length, falseAlarms: flags.filter(({ flagged, bargain }) => flagged && !bargain).length };
}

describe("accuracy on a simulated market of 1,000 cars", () => {
  const market = simulateMarket(1000, 15).map((car) => ({ ...car, value: estimate(car, car.comparables) }));

  it("is usually within 4% of what a car is really worth", () => {
    const errors = market.map(({ value, worth }) => (value ? Math.abs(value.mid / worth - 1) : 1)).sort((a, b) => a - b);
    console.info(`Typical error ${(errors[500] * 100).toFixed(1)}%, nine in ten within ${(errors[900] * 100).toFixed(1)}%`);
    expect(errors[500]).toBeLessThan(0.04);
    expect(errors[900]).toBeLessThan(0.1);
  });

  it("finds the bargains the old rule couldn't see", () => {
    const now = score(market.map(({ asking, value, bargain }) => ({ bargain, flagged: Boolean(value) && looksCheap(asking, value!.mid) })));
    const before = score(
      market.map(({ asking, year, miles, bargain }) => ({
        bargain,
        flagged: looksCheap(asking, getVehicleAnalytics({ make: "Porsche", model: "911 GT3", year, miles, price: asking }, new Date("2025-06-01")).estimatedMarketValue),
      }))
    );
    console.info(`Similar cars: ${now.found} of ${now.bargains} bargains, ${now.falseAlarms} false alarms. Old rule: ${before.found} of ${before.bargains}, ${before.falseAlarms} false alarms`);
    expect(before.found).toBe(0);
    expect(now.found / now.bargains).toBeGreaterThan(0.8);
    expect(now.falseAlarms).toBeLessThan(40);
  });

  it("gets better with more similar cars", () => {
    const typicalError = (count: number) => {
      const errors = simulateMarket(250, count, 11).flatMap((car) => { const value = estimate(car, car.comparables); return value ? [Math.abs(value.mid / car.worth - 1)] : []; }).sort((a, b) => a - b);
      return errors[Math.floor(errors.length / 2)];
    };
    const [few, some, many] = [8, 20, 50].map(typicalError);
    console.info(`Typical error with 8, 20 and 50 similar cars: ${[few, some, many].map((error) => `${(error * 100).toFixed(1)}%`).join(", ")}`);
    expect(few).toBeGreaterThan(some);
    expect(some).toBeGreaterThan(many);
  });
});
