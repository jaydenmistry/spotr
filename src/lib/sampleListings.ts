// The marketing page's sample cars: five from the demo. They're made up, but
// every score, estimate and max offer comes from getOpportunityAssessment(), so
// the page can't disagree with the app.
import type { BuyBoxConfig } from "./buyBox";
import { DEMO_BUY_BOX, DEMO_CARS, demoListing, demoValuation, demoVin } from "./demoCars";
import { getOpportunityAssessment, type OpportunityAssessment } from "./opportunity";
import type { Photo } from "./photos";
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

const DAYS_AGO: Record<string, number> = { "FERRARI-458": 3, "PORSCHE-911": 0, "MCLAREN-720S": 2, "CHEVROLET-CORVETTE": 1, "TOYOTA-TACOMA": 5 };

export const SAMPLE_LISTINGS: SampleListing[] = DEMO_CARS.filter(({ key }) => key in DAYS_AGO).map((car) => ({
  photo: car.photo,
  lead: {
    ...demoListing(car),
    id: demoVin(car),
    searchZip: null,
    searchRadius: null,
    stage: "New Leads",
    sellerName: null,
    createdAt: new Date(SAMPLE_NOW.getTime() - DAYS_AGO[car.key] * DAY_MS).toISOString(),
    market: demoValuation(demoVin(car))?.estimate,
  },
}));

/** Scores and orders the samples the way the Opportunity Feed does: score, then newest. */
export function rankSamples(buyBox: BuyBoxConfig = DEMO_BUY_BOX): RankedSample[] {
  return SAMPLE_LISTINGS.map((listing) => ({
    ...listing,
    assessment: getOpportunityAssessment(listing.lead, buyBox, SAMPLE_NOW),
  })).sort(
    (a, b) =>
      b.assessment.finalOpportunityScore - a.assessment.finalOpportunityScore ||
      Date.parse(b.lead.createdAt) - Date.parse(a.lead.createdAt)
  );
}
