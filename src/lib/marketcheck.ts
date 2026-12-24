// Marketcheck listing shapes and the single approved mapping from a provider
// listing to a Lead row. Lead.trim must only ever be populated here (or by the
// labeled fixture seed script) — enforced by a test in marketcheck.test.ts.
import type { Prisma } from "@prisma/client";
import axios from "axios";
import { safePhotoUrl } from "@/lib/url";
import type { Comparable } from "@/lib/valuation";

export interface MarketcheckListing {
  vin?: string;
  heading?: string;
  dist?: number;
  distance?: number;
  price?: number;
  miles?: number;
  source?: string;
  vdp_url?: string;
  build?: {
    year?: number;
    make?: string;
    model?: string;
    trim?: string;
  };
  dealer?: {
    city?: string;
    state?: string;
    name?: string;
    website?: string;
    distance?: number;
  };
  media?: {
    photo_links?: string[];
  };
}

export function getListingDistance(listing: MarketcheckListing) {
  const distance = listing.dist ?? listing.distance ?? listing.dealer?.distance;
  return typeof distance === "number" && Number.isFinite(distance) ? Number(distance.toFixed(1)) : null;
}

/** A listing ready to save, once the route adds whose workspace it goes in. */
export type PulledLead = Omit<Prisma.LeadCreateManyInput, "workspaceId">;

export function mapMarketcheckListing(
  listing: MarketcheckListing,
  searchZip: string,
  searchRadius: number
): PulledLead {
  return {
    vin: listing.vin || null,
    listingTitle: listing.heading || null,
    year: listing.build?.year || null,
    make: listing.build?.make || "Unknown Make",
    model: listing.build?.model || listing.heading || "Unknown Model",
    trim: listing.build?.trim || null,
    // Null, never 0: a missing number has to read as unknown, not as a free car or a new one.
    price: listing.price || null,
    miles: listing.miles || null,
    distanceMiles: getListingDistance(listing),
    searchZip,
    searchRadius,
    city: listing.dealer?.city || null,
    state: listing.dealer?.state || null,
    source: listing.source || listing.dealer?.website || "Marketcheck",
    vdp_url: listing.vdp_url || null,
    photo_url: safePhotoUrl(listing.media?.photo_links?.[0]),
    sellerName: listing.dealer?.name || null,
    stage: "New Leads",
  };
}

/** The provider allows at most 50 rows a page here, and one page is one metered call. */
const SIMILAR_ROWS = 50;
/** Enough of the exact trim to ignore the others. */
const ENOUGH_OF_ONE_TRIM = 10;

/**
 * Cars like this one that left dealers' sites in the last 90 days (all this
 * endpoint covers), with the last price each was listed for: Marketcheck
 * doesn't know what they sold for.
 * One metered call. Marketcheck's terms don't allow keeping the results, so
 * they go straight back to whoever asked and are never stored.
 */
export async function findSimilarSold(
  apiKey: string,
  car: { year: number; make: string; model: string; trim: string | null; zip: string }
): Promise<{ cars: Comparable[]; sameTrim: boolean }> {
  const { data } = await axios.get<{ listings?: MarketcheckListing[] }>("https://api.marketcheck.com/v2/search/car/recents", {
    params: {
      api_key: apiKey,
      make: car.make,
      model: car.model,
      year_range: `${car.year - 1}-${car.year + 1}`,
      zip: car.zip,
      radius: 100,
      sold: true,
      rows: SIMILAR_ROWS,
      sort_by: "last_seen",
      sort_order: "desc",
    },
    timeout: 15_000,
  });

  const priced = (data.listings ?? []).filter(({ build, price, miles }) => build?.year && price && miles);
  const matching = priced.filter(({ build }) => car.trim && build?.trim === car.trim);
  const sameTrim = matching.length >= ENOUGH_OF_ONE_TRIM;
  return { sameTrim, cars: (sameTrim ? matching : priced).map(({ build, price, miles }) => ({ year: build!.year!, miles: miles!, price: price! })) };
}
