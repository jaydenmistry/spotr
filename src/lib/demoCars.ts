// The cars in the demo and on the marketing page. All made up: SPOTR- VINs mark
// them as samples everywhere, and only the photos are real (src/lib/photos.ts).
import { DEFAULT_BUY_BOX, type BuyBoxConfig } from "./buyBox";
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
  /** How many similar cars there are to compare it with, and which ones the simulated market deals it. */
  similar: number;
  seed: number;
}

export const DEMO_CARS: DemoCar[] = [
  { key: "PORSCHE-911", title: "2020 Porsche 911 Carrera S", year: 2020, make: "Porsche", model: "911 Carrera S", price: 121900, miles: 18400, distanceMiles: 12.4, city: "Lawrenceville", photo: CAR_PHOTOS.porsche, worth: 130800, similar: 24, seed: 8 },
  { key: "FERRARI-458", title: "2013 Ferrari 458 Italia", year: 2013, make: "Ferrari", model: "458 Italia", price: 214900, miles: 15900, distanceMiles: 52.7, city: "Athens", photo: CAR_PHOTOS.ferrari, worth: 226500, similar: 14, seed: 163 },
  { key: "TOYOTA-TACOMA", title: "2018 Toyota Tacoma TRD Sport", year: 2018, make: "Toyota", model: "Tacoma", price: 31900, miles: 48700, distanceMiles: 19.6, city: "Duluth", photo: CAR_PHOTOS.tacoma, worth: 33800, similar: 38, seed: 20 },
  { key: "CHEVROLET-CORVETTE", title: "2021 Chevrolet Corvette Stingray", year: 2021, make: "Chevrolet", model: "Corvette", price: 72900, miles: 21300, distanceMiles: 24.1, city: "Marietta", photo: CAR_PHOTOS.corvette, worth: 70500, similar: 31, seed: 8 },
  { key: "MCLAREN-720S", title: "2018 McLaren 720S", year: 2018, make: "McLaren", model: "720S", price: 219500, miles: 11200, distanceMiles: 31.8, city: "Atlanta", photo: CAR_PHOTOS.mclaren, worth: 226000, similar: 11, seed: 83 },
  { key: "FORD-F150", title: "2022 Ford F-150 XLT", year: 2022, make: "Ford", model: "F-150", price: 33500, miles: 41200, distanceMiles: 34.8, city: "Kennesaw", photo: CAR_PHOTOS.f150, worth: 37200, similar: 44, seed: 26 },
  { key: "JEEP-WRANGLER", title: "2020 Jeep Wrangler Rubicon", year: 2020, make: "Jeep", model: "Wrangler", price: 36900, miles: 36800, distanceMiles: 22.3, city: "Alpharetta", photo: CAR_PHOTOS.wrangler, worth: 38900, similar: 36, seed: 17 },
  { key: "SUBARU-STI", title: "2015 Subaru WRX STI", year: 2015, make: "Subaru", model: "WRX STI", price: 24800, miles: null, distanceMiles: 47.5, city: "Gainesville", photo: CAR_PHOTOS.sti, worth: 24500, similar: 18, seed: 1 },
  { key: "MAZDA-MIATA", title: "2020 Mazda MX-5 Miata Club", year: 2020, make: "Mazda", model: "MX-5 Miata", price: 21900, miles: 28300, distanceMiles: 15.2, city: "Norcross", photo: CAR_PHOTOS.miata, worth: 24200, similar: 22, seed: 6 },
  { key: "MERCEDES-C63", title: "2018 Mercedes-AMG C 63", year: 2018, make: "Mercedes-Benz", model: "C-Class", price: 43900, miles: 39500, distanceMiles: 28.9, city: "Atlanta", photo: CAR_PHOTOS.c63, worth: 42500, similar: 19, seed: 86 },
  { key: "TOYOTA-4RUNNER", title: "2020 Toyota 4Runner TRD Pro", year: 2020, make: "Toyota", model: "4Runner", price: 42900, miles: 44100, distanceMiles: 18.7, city: "Roswell", photo: CAR_PHOTOS.fourRunner, worth: 45400, similar: 29, seed: 40 },
  { key: "BMW-M3", title: "2021 BMW M3 Competition", year: 2021, make: "BMW", model: "M3", price: 66900, miles: 24700, distanceMiles: 41.6, city: "Peachtree City", photo: CAR_PHOTOS.m3, worth: 68900, similar: 26, seed: 6 },
  { key: "AUDI-RS5", title: "2021 Audi RS 5 Sportback", year: 2021, make: "Audi", model: "RS 5", price: 57500, miles: 31400, distanceMiles: 9.8, city: "Suwanee", photo: CAR_PHOTOS.rs5, worth: 56000, similar: 13, seed: 153 },
];

/** What the demo's desk buys. The main page starts from it too, so a car scores the same in both. */
export const DEMO_BUY_BOX: BuyBoxConfig = {
  ...DEFAULT_BUY_BOX,
  yearMin: 2012,
  yearMax: 2024,
  maxMileage: 50000,
  acquisitionMin: 15000,
  acquisitionMax: 225000,
  targetMinGross: 4000,
  makeRules: [
    { make: "Porsche", priority: "Core" },
    { make: "Toyota", priority: "Core" },
    { make: "Ford", priority: "Core" },
    { make: "Ferrari", priority: "Opportunistic" },
    { make: "McLaren", priority: "Opportunistic" },
    { make: "Chevrolet", priority: "Opportunistic" },
    { make: "Jeep", priority: "Opportunistic" },
  ],
  excludedKeywords: ["salvage", "rebuilt"],
};

export const demoVin = (car: Pick<DemoCar, "key">) => `SPOTR-DEMO-${car.key}`;

const valuations = new Map<string, Valuation | null>();

/** A sample car priced against similar sample cars. Null for a real car, or a sample that can't be priced. */
export function demoValuation(vin: string | null | undefined): Valuation | null {
  const car = DEMO_CARS.find((candidate) => demoVin(candidate) === vin);
  if (!vin || !car) return null;
  const known = valuations.get(vin);
  if (known !== undefined) return known;

  const comparables = simulateSimilarCars({ year: car.year, miles: car.miles ?? 30000, worth: car.worth }, { count: car.similar, seed: car.seed });
  const valuation = valueFromComparables(car, comparables, "similar sample cars");
  valuations.set(vin, valuation);
  return valuation;
}

/** A sample car as a listing, the way a pull would have saved it. */
export function demoListing(car: DemoCar) {
  const { key: _key, title, photo, worth: _worth, similar: _similar, seed: _seed, ...listing } = car;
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
