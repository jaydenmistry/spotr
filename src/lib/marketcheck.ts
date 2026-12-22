// Marketcheck listing shapes and the single approved mapping from a provider
// listing to a Lead row. Lead.trim must only ever be populated here (or by the
// labeled fixture seed script) — enforced by a test in marketcheck.test.ts.
import type { Prisma } from "@prisma/client";
import { safePhotoUrl } from "@/lib/url";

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
