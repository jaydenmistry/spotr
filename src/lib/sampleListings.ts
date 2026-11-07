// Sample listings for the marketing page. The cars are synthetic (SPOTR- VINs,
// so the app treats them as fixtures), but every score, estimate and max offer
// comes from getOpportunityAssessment(), so the page can't disagree with the app.
import { DEFAULT_BUY_BOX, type BuyBoxConfig } from "./buyBox";
import { getOpportunityAssessment, type OpportunityAssessment } from "./opportunity";
import { CAR_PHOTOS, type Photo } from "./photos";
import type { LeadRecord } from "./vehicleAnalytics";

/** Fixed clock: the prerendered HTML and the browser must score cars identically. */
export const SAMPLE_NOW = new Date("2026-12-01T15:00:00.000Z");

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SampleListing {
  lead: LeadRecord;
  photo: Photo;
}

export interface RankedSample extends SampleListing {
  assessment: OpportunityAssessment;
}

type SampleCar = Pick<LeadRecord, "year" | "make" | "model" | "price" | "miles" | "distanceMiles" | "city"> & {
  title: string;
  daysAgo: number;
  photo: Photo;
};

function sample({ title, daysAgo, photo, ...car }: SampleCar, index: number): SampleListing {
  const id = `SPOTR-SAMPLE-${index + 1}`;
  return {
    photo,
    lead: {
      ...car,
      id,
      vin: id,
      listingTitle: title,
      state: "GA",
      searchZip: null,
      searchRadius: null,
      source: "Sample data",
      vdp_url: `https://example.com/${id}`,
      photo_url: `/photos/${photo.name}-960.webp`,
      stage: "New Leads",
      sellerName: null,
      createdAt: new Date(SAMPLE_NOW.getTime() - daysAgo * DAY_MS).toISOString(),
    },
  };
}

export const SAMPLE_LISTINGS: SampleListing[] = [
  { title: "2013 Ferrari 458 Italia", year: 2013, make: "Ferrari", model: "458 Italia", price: 214900, miles: 15900, distanceMiles: 52.7, city: "Athens", daysAgo: 3, photo: CAR_PHOTOS.ferrari },
  { title: "2020 Porsche 911 Carrera S", year: 2020, make: "Porsche", model: "911 Carrera S", price: 121900, miles: 18400, distanceMiles: 12.4, city: "Lawrenceville", daysAgo: 0, photo: CAR_PHOTOS.porsche },
  { title: "2018 McLaren 720S", year: 2018, make: "McLaren", model: "720S", price: 219500, miles: 11200, distanceMiles: 31.8, city: "Atlanta", daysAgo: 2, photo: CAR_PHOTOS.mclaren },
  { title: "2021 Chevrolet Corvette Stingray", year: 2021, make: "Chevrolet", model: "Corvette", price: 72900, miles: 21300, distanceMiles: 24.1, city: "Marietta", daysAgo: 1, photo: CAR_PHOTOS.corvette },
  { title: "2018 Toyota Tacoma TRD Sport", year: 2018, make: "Toyota", model: "Tacoma", price: 31900, miles: 48700, distanceMiles: 19.6, city: "Duluth", daysAgo: 5, photo: CAR_PHOTOS.tacoma },
].map(sample);

export const SAMPLE_BUY_BOX: BuyBoxConfig = {
  ...DEFAULT_BUY_BOX,
  yearMin: 2012,
  yearMax: 2023,
  maxMileage: 50000,
  acquisitionMin: 20000,
  acquisitionMax: 250000,
  targetMinGross: 5000,
  makeRules: [
    { make: "Porsche", priority: "Core" },
    { make: "Ferrari", priority: "Opportunistic" },
    { make: "Toyota", priority: "Core" },
    { make: "McLaren", priority: "Opportunistic" },
    { make: "Chevrolet", priority: "Opportunistic" },
  ],
};

/** Scores and orders the samples the way the Opportunity Feed does: score, then newest. */
export function rankSamples(buyBox: BuyBoxConfig = SAMPLE_BUY_BOX): RankedSample[] {
  return SAMPLE_LISTINGS.map((listing) => ({
    ...listing,
    assessment: getOpportunityAssessment(listing.lead, buyBox, SAMPLE_NOW),
  })).sort(
    (a, b) =>
      b.assessment.finalOpportunityScore - a.assessment.finalOpportunityScore ||
      Date.parse(b.lead.createdAt) - Date.parse(a.lead.createdAt)
  );
}
