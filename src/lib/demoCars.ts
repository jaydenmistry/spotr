// The cars in the demo and on the marketing page. All made up: SPOTR- VINs mark
// them as samples everywhere, and only the photos are real (src/lib/photos.ts).
import { CAR_PHOTOS, type Photo } from "./photos";
import { simulateSimilarCars } from "./simulatedMarket";
import { SITE_URL } from "./site";
import { valueFromComparables, type Valuation } from "./valuation";
import type { LeadRecord } from "./vehicleAnalytics";

export interface DemoCar {
  key: string;
  title: string;
  year: number;
  make: string;
  model: string;
  price: number;
  miles: number | null;
  distanceMiles: number;
  city: string;
  photo: Photo;
  /** Its true value on the simulated market. Scoring never sees this; it has to work it out from the similar cars. */
  worth: number;
  /** How many similar cars there are to compare it with. */
  similar: number;
}

export const DEMO_CARS: DemoCar[] = [
  { key: "PORSCHE-911", title: "2020 Porsche 911 Carrera S", year: 2020, make: "Porsche", model: "911 Carrera S", price: 121900, miles: 18400, distanceMiles: 12.4, city: "Lawrenceville", photo: CAR_PHOTOS.porsche, worth: 131100, similar: 24 },
  { key: "FERRARI-458", title: "2013 Ferrari 458 Italia", year: 2013, make: "Ferrari", model: "458 Italia", price: 214900, miles: 15900, distanceMiles: 52.7, city: "Athens", photo: CAR_PHOTOS.ferrari, worth: 207000, similar: 14 },
  { key: "TOYOTA-TACOMA", title: "2018 Toyota Tacoma TRD Sport", year: 2018, make: "Toyota", model: "Tacoma", price: 31900, miles: 48700, distanceMiles: 19.6, city: "Duluth", photo: CAR_PHOTOS.tacoma, worth: 33000, similar: 38 },
  { key: "CHEVROLET-CORVETTE", title: "2021 Chevrolet Corvette Stingray", year: 2021, make: "Chevrolet", model: "Corvette", price: 72900, miles: 21300, distanceMiles: 24.1, city: "Marietta", photo: CAR_PHOTOS.corvette, worth: 75000, similar: 31 },
  { key: "MCLAREN-720S", title: "2018 McLaren 720S", year: 2018, make: "McLaren", model: "720S", price: 219500, miles: 11200, distanceMiles: 31.8, city: "Atlanta", photo: CAR_PHOTOS.mclaren, worth: 231500, similar: 11 },
];

export const demoVin = (car: Pick<DemoCar, "key">) => `SPOTR-DEMO-${car.key}`;

/** A stable starting point for each car's random numbers. */
const seedOf = (key: string) => [...key].reduce((seed, letter) => (seed * 31 + letter.charCodeAt(0)) | 0, 17);

const valuations = new Map<string, Valuation | null>();

/** A sample car priced against similar sample cars. Null for a real car, or a sample that can't be priced. */
export function demoValuation(vin: string | null | undefined): Valuation | null {
  const car = DEMO_CARS.find((candidate) => demoVin(candidate) === vin);
  if (!vin || !car) return null;
  const known = valuations.get(vin);
  if (known !== undefined) return known;

  const comparables = simulateSimilarCars({ year: car.year, miles: car.miles ?? 30000, worth: car.worth }, { count: car.similar, seed: seedOf(car.key) });
  const valuation = valueFromComparables(car, comparables, "similar sample cars");
  valuations.set(vin, valuation);
  return valuation;
}

/** A sample car as a listing, the way a pull would have saved it. */
export function demoListing(car: DemoCar) {
  const { key: _key, title, photo, worth: _worth, similar: _similar, ...listing } = car;
  return {
    ...listing,
    vin: demoVin(car),
    listingTitle: title,
    state: "GA",
    source: "Sample data",
    // There's no real listing behind it, so the link credits the photo instead.
    vdp_url: `${SITE_URL}/data-sources#photos`,
    photo_url: `/photos/${photo.name}-960.webp`,
  } satisfies Partial<LeadRecord>;
}
