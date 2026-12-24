import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isFixtureLead } from "./opportunity";
import { CAR_PHOTOS, PHOTO_CREDITS, photoSrcSet } from "./photos";
import { DEMO_BUY_BOX } from "./demoCars";
import { rankSamples, SAMPLE_LISTINGS } from "./sampleListings";

const recommendations = (targetMinGross: number) =>
  Object.fromEntries(
    rankSamples({ ...DEMO_BUY_BOX, targetMinGross }).map(({ lead, assessment }) => [lead.make, assessment.recommendation])
  );

describe("sample listings", () => {
  it("are marked as fixtures so nothing mistakes them for real cars", () => {
    expect(SAMPLE_LISTINGS.every(({ lead }) => isFixtureLead(lead))).toBe(true);
  });

  it("are ranked by the app's own score, highest first", () => {
    const scores = rankSamples().map(({ assessment }) => assessment.finalOpportunityScore);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("start with a mix of recommendations", () => {
    const seen = new Set(rankSamples().map(({ assessment }) => assessment.recommendation));
    expect(seen).toEqual(new Set(["BUY", "INVESTIGATE", "PASS"]));
  });

  it("change recommendation when the gross target moves", () => {
    expect(recommendations(2000).McLaren).toBe("BUY");
    expect(recommendations(4000).McLaren).toBe("INVESTIGATE");
    expect(recommendations(12000).Ferrari).toBe("INVESTIGATE");
  });

  it("turn into a pass when their make is marked Avoid", () => {
    const makeRules = [{ make: "Ferrari", priority: "Avoid" as const }];
    const ferrari = rankSamples({ ...DEMO_BUY_BOX, makeRules }).find(({ lead }) => lead.make === "Ferrari");
    expect(ferrari?.assessment.buyBoxMatch.excluded).toBe(true);
    expect(ferrari?.assessment.recommendation).toBe("PASS");
  });

  it("score the same whatever day the page is viewed", () => {
    expect(rankSamples()).toEqual(rankSamples());
    expect(rankSamples().map(({ assessment }) => assessment.listingAgeDays)).toContain(0);
  });
});

describe("photos", () => {
  it("exist on disk in every size and format", () => {
    for (const photo of Object.values(CAR_PHOTOS)) {
      for (const width of photo.widths) {
        for (const format of ["avif", "webp"]) {
          const file = path.join(process.cwd(), "public/photos", `${photo.name}-${width}.${format}`);
          expect(existsSync(file), file).toBe(true);
        }
      }
    }
  });

  it("all carry a credit with an author, license, and source", () => {
    for (const credit of PHOTO_CREDITS) {
      expect(credit.author).not.toBe("");
      expect(credit.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\//);
      expect(credit.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    }
  });

  it("build a srcset per format", () => {
    expect(photoSrcSet("ferrari-458", [320, 960], "avif")).toBe("/photos/ferrari-458-320.avif 320w, /photos/ferrari-458-960.avif 960w");
  });
});
