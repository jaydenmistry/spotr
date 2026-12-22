import type { Prisma } from "@prisma/client";

// Excludes legacy demo rows (fixture VINs, unsplash photos) and listings
// without a real VDP link/photo. Shared by the lead list and feed endpoints.
export const VERIFIED_LISTING_FILTER: Prisma.LeadWhereInput = {
  AND: [
    { vdp_url: { not: null } },
    { vdp_url: { not: "#" } },
    { photo_url: { not: null } },
    { NOT: [{ vin: { startsWith: "SPOTR-" } }, { vin: { startsWith: "LIVE-" } }] },
    { NOT: { photo_url: { contains: "images.unsplash.com" } } },
  ],
};

/** What a workspace's lists show. A demo holds nothing but sample cars, which the verified filter would hide. */
export function listingFilter({ demo }: { demo: boolean }): Prisma.LeadWhereInput {
  return demo ? {} : VERIFIED_LISTING_FILTER;
}

/** The feed also shows labeled fixtures (scripts/seed-feed-fixtures.mjs), in development only. */
export function feedListingFilter(member: { demo: boolean }): Prisma.LeadWhereInput {
  return !member.demo && process.env.NODE_ENV !== "production"
    ? { OR: [VERIFIED_LISTING_FILTER, { vin: { startsWith: "SPOTR-FEED-" } }] }
    : listingFilter(member);
}
