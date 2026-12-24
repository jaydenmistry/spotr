// What a car is worth, judged by similar cars instead of by its own asking
// price. Pure and deterministic, so src/lib/valuation.test.ts can measure how
// often it finds a real bargain.

/** A similar car and the last price it was listed for. Never a sale price: nobody publishes those. */
export interface Comparable {
  year: number;
  miles: number;
  price: number;
}

export interface MarketEstimate {
  /** The middle half of the similar cars, moved to this car's year and mileage. */
  low: number;
  mid: number;
  high: number;
  /** How many similar cars it rests on, after leaving out the odd ones. */
  count: number;
  /** Where they came from, in words a buyer can check. */
  source: string;
}

/** Fewer similar cars than this says more about them than about the market (the accuracy tests start here too). */
export const MIN_COMPARABLES = 8;

// One mile or one model year changes a price by a percentage, not a fixed
// amount, so everything below works on logarithms. These bounds only stop a
// handful of strange cars from inventing an absurd trend.
const PER_MILE = { min: -0.00002, max: 0 };
const PER_YEAR = { min: -0.05, max: 0.2 };
/** Pairs closer together than this are mostly noise. */
const MIN_MILES_APART = 4000;
const ROUNDS = 4;
/** Cars further than this many typical deviations from the middle are left out. */
const ODD_ONE_OUT = 3;

function median(values: number[]): number {
  return quantile(values, 0.5);
}

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const below = Math.floor(position);
  return sorted[below] + (sorted[Math.min(below + 1, sorted.length - 1)] - sorted[below]) * (position - below);
}

/**
 * How much y changes per unit of x: the median slope over every pair of
 * points (Theil–Sen). A few salvage titles or typos can't drag it around the
 * way they would an average.
 */
function typicalSlope(points: { x: number; y: number }[], minApart: number, bounds: { min: number; max: number }): number {
  const slopes: number[] = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const apart = points[i].x - points[j].x;
      if (Math.abs(apart) >= minApart) slopes.push((points[i].y - points[j].y) / apart);
    }
  }
  if (slopes.length === 0) return Math.max(bounds.min, Math.min(0, bounds.max));
  return Math.max(bounds.min, Math.min(median(slopes), bounds.max));
}

/** An estimate, and the similar cars it rests on. */
export interface Valuation {
  estimate: MarketEstimate;
  used: Comparable[];
}

/** A trend learned from these cars says little about one far outside them. */
function sitsAmong(car: { year: number; miles: number }, similar: Comparable[]): boolean {
  const years = similar.map((comp) => comp.year);
  const miles = similar.map((comp) => comp.miles);
  const oneYear = new Set(years).size === 1;
  return (
    // With a single model year there's no way to tell what another year is worth.
    (oneYear ? car.year === years[0] : car.year >= Math.min(...years) - 1 && car.year <= Math.max(...years) + 1) &&
    car.miles >= Math.min(...miles) * 0.5 &&
    car.miles <= Math.max(...miles) * 1.3
  );
}

/**
 * Prices a car against similar ones:
 * 1. learn from those cars what a mile and a model year are worth,
 * 2. move each one to this car's year and mileage,
 * 3. leave out the ones that still don't make sense,
 * 4. take the middle.
 * Null when there aren't enough similar cars, this one is too different from
 * them, or its year or mileage is unknown (which older rows store as 0).
 */
export function valueFromComparables(
  car: { year: number | null; miles: number | null },
  comparables: Comparable[],
  source: string
): Valuation | null {
  const { year, miles } = car;
  const similar = comparables.filter((comp) => comp.price > 0 && comp.miles >= 0 && comp.year > 0);
  if (!year || !miles || similar.length < MIN_COMPARABLES || !sitsAmong({ year, miles }, similar)) return null;

  // Older cars also have more miles, so the two effects are untangled by
  // measuring each one with the other taken out, a few times over.
  let perMile = 0;
  let perYear = 0;
  for (let round = 0; round < ROUNDS; round++) {
    perMile = typicalSlope(similar.map((comp) => ({ x: comp.miles, y: Math.log(comp.price) - perYear * comp.year })), MIN_MILES_APART, PER_MILE);
    perYear = typicalSlope(similar.map((comp) => ({ x: comp.year, y: Math.log(comp.price) - perMile * comp.miles })), 1, PER_YEAR);
  }

  const adjusted = similar.map((comp) => ({ comp, value: Math.log(comp.price) + perMile * (miles - comp.miles) + perYear * (year - comp.year) }));
  const middle = median(adjusted.map(({ value }) => value));
  const deviation = Math.max(1.4826 * median(adjusted.map(({ value }) => Math.abs(value - middle))), 0.02);
  const kept = adjusted.filter(({ value }) => Math.abs(value - middle) <= ODD_ONE_OUT * deviation);
  if (kept.length < MIN_COMPARABLES) return null;

  const values = kept.map(({ value }) => value);
  const [low, mid, high] = [0.25, 0.5, 0.75].map((q) => Math.round(Math.exp(quantile(values, q))));
  return { estimate: { low, mid, high, count: kept.length, source }, used: kept.map(({ comp }) => comp) };
}
