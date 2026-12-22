// Similar cars for the demo and the marketing page, and the market the accuracy
// tests measure against. Nothing here is real data. It's deliberately messy, and
// not built the way src/lib/valuation.ts thinks: mileage hurts less and less as
// it adds up, options and condition move prices about 10% either way, and a few
// listings are salvage titles or typos.
import type { Comparable } from "./valuation";

/** Repeatable random numbers: the same seed always gives the same cars. */
export function randomNumbers(seed: number) {
  let state = seed;
  const uniform = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  const between = (low: number, high: number) => low + uniform() * (high - low);
  return { uniform, normal, between };
}

const wear = (miles: number) => 0.62 + 0.38 * Math.exp(-miles / 70000);

/** What the same model is worth at another year and mileage, relative to this car. */
export function relativeWorth(car: { year: number; miles: number }, other: { year: number; miles: number }, yearlyLoss: number): number {
  return ((1 - yearlyLoss) ** (car.year - other.year) * wear(other.miles)) / wear(car.miles);
}

/** Similar cars on the simulated market, for a car whose true worth is known. */
export function simulateSimilarCars(
  car: { year: number; miles: number; worth: number },
  { count, seed, yearlyLoss = 0.09, spread = 0.1 }: { count: number; seed: number; yearlyLoss?: number; spread?: number }
): Comparable[] {
  const { uniform, normal, between } = randomNumbers(seed);
  return Array.from({ length: count }, () => {
    const year = Math.round(car.year + between(-1.4, 1.4));
    const miles = Math.round(Math.max(1500, car.miles * between(0.4, 1.3) + between(0, 22000)));
    const odd = uniform();
    const noise = odd < 0.04 ? between(0.45, 0.65) : odd < 0.05 ? 10 : Math.exp(spread * normal());
    return { year, miles, price: Math.round((car.worth * relativeWorth(car, { year, miles }, yearlyLoss) * noise) / 50) * 50 };
  });
}
