import { NextResponse } from "next/server";
import axios, { AxiosError } from "axios";
import { EXOTIC_MAKES } from "@/lib/vehicleAnalytics";
import { mapMarketcheckListing, type MarketcheckListing, type PulledLead } from "@/lib/marketcheck";
import { requireMember, type Member } from "@/lib/auth";
import type { WorkspaceDb } from "@/lib/db/workspaceDb";
import { pullDemoCars } from "@/lib/demo";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { TERMINAL_STAGES } from "@/lib/stages";

const MARKETCHECK_API_KEY = process.env.MARKETCHECK_API_KEY;
const DEFAULT_ZIP_CODE = "30043";
const DEFAULT_SEARCH_RADIUS_MILES = 100;
const MAX_SEARCH_RADIUS_MILES = 100;
const MAX_PULL_LIMIT = 1500;
const DEFAULT_PULL_LIMIT = 1000;
const BATCH_SIZE = 100;

interface FetchPayload {
  limit?: number;
  makes?: string[];
  minPrice?: number;
  maxPrice?: number;
  zipCode?: string;
  radiusMiles?: number;
}

interface MarketcheckResponse {
  listings?: MarketcheckListing[];
  num_found?: number;
}

interface ProviderIssue {
  make: string;
  message: string;
}

function clampLimit(limit: unknown) {
  const parsed = typeof limit === "number" ? limit : Number(limit);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_PULL_LIMIT;
  }

  return Math.max(100, Math.min(MAX_PULL_LIMIT, Math.round(parsed)));
}

function getPayloadValue(payload: unknown): FetchPayload {
  if (!payload || typeof payload !== "object") {
    return {};
  }

  return payload as FetchPayload;
}

function normalizeMakes(makes: unknown) {
  if (!Array.isArray(makes)) {
    return []; // Empty means all makes
  }

  const selected = makes
    .filter((make): make is string => typeof make === "string")
    .map(make => make.trim())
    .filter(make => make.length > 0);

  return selected;
}

function normalizePrice(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function normalizeZip(value: unknown) {
  const zip = typeof value === "string" ? value.trim() : "";
  return /^\d{5}$/.test(zip) ? zip : DEFAULT_ZIP_CODE;
}

function normalizeRadius(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_SEARCH_RADIUS_MILES;
  }

  return Math.max(10, Math.min(MAX_SEARCH_RADIUS_MILES, Math.round(parsed)));
}

function isStartBeyondResultsError(error: unknown) {
  if (!axios.isAxiosError(error)) {
    return false;
  }

  const axiosError = error as AxiosError<{ message?: string }>;
  return (
    axiosError.response?.status === 422 &&
    typeof axiosError.response.data?.message === "string" &&
    axiosError.response.data.message.includes("Start parameter greater than num_found")
  );
}

function isRateLimitError(error: unknown) {
  return axios.isAxiosError(error) && error.response?.status === 429;
}

function getProviderErrorMessage(error: unknown) {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error ? error.message : "Unknown provider error";
  }

  const message = (error.response?.data as { message?: string } | undefined)?.message;
  return message || error.message || "Unknown provider error";
}

async function fetchMarketcheckLeads({
  limit,
  makes,
  minPrice,
  maxPrice,
  zipCode,
  radiusMiles,
}: {
  limit: number;
  makes: string[];
  minPrice?: number;
  maxPrice?: number;
  zipCode: string;
  radiusMiles: number;
}) {
  if (!MARKETCHECK_API_KEY) {
    return {
      leads: [],
      issues: [{ make: "Marketcheck", message: "Marketcheck API key is not configured" }],
    };
  }

  const leads: PulledLead[] = [];
  const issues: ProviderIssue[] = [];
  const makesToFetch = makes.length > 0 ? makes : [undefined];
  const perMakeLimit = Math.ceil(limit / makesToFetch.length);

  for (const make of makesToFetch) {
    let offset = 0;
    let totalFoundForMake: number | null = null;

    while (leads.filter((lead) => make ? lead.make === make : true).length < perMakeLimit && leads.length < limit) {
      if (totalFoundForMake !== null && offset >= totalFoundForMake) {
        break;
      }

      const rows = Math.min(BATCH_SIZE, perMakeLimit - leads.filter((lead) => make ? lead.make === make : true).length);
      let response;

      try {
        const params: any = {
          api_key: MARKETCHECK_API_KEY,
          zip: zipCode,
          radius: radiusMiles,
          rows,
          start: offset,
          price_range: `${minPrice || 0}-${maxPrice || 2000000}`,
        };
        if (make) {
          params.make = make;
        }

        response = await axios.get<MarketcheckResponse>(
          "https://api.marketcheck.com/v2/search/car/active",
          { params }
        );
      } catch (error) {
        if (isStartBeyondResultsError(error)) {
          break;
        }

        issues.push({ make: make ?? "all", message: getProviderErrorMessage(error) });
        if (isRateLimitError(error)) {
          return { leads: leads.slice(0, limit), issues };
        }

        break;
      }

      totalFoundForMake = response.data.num_found ?? totalFoundForMake;
      const listings = response.data.listings || [];

      if (listings.length === 0) {
        break;
      }

      leads.push(
        ...listings
          .map((listing) => mapMarketcheckListing(listing, zipCode, radiusMiles))
          .filter((lead) => lead.vin && lead.vdp_url && lead.photo_url)
          .filter((lead) => (lead.price || 0) >= (minPrice || 0))
          .filter((lead) => !maxPrice || (lead.price || 0) <= maxPrice)
      );
      offset += listings.length;
    }
  }

  return { leads: leads.slice(0, limit), issues };
}

/** Listings already in Spotr, by VIN, with the fields a later pull can change. */
async function getExistingLeads(db: WorkspaceDb, vins: string[]) {
  const existing = new Map<string, { price: number | null; miles: number | null }>();

  for (let index = 0; index < vins.length; index += 500) {
    const found = await db.lead.findMany({
      where: { vin: { in: vins.slice(index, index + 500) } },
      select: { vin: true, price: true, miles: true },
    });
    found.forEach(({ vin, price, miles }) => {
      if (vin) existing.set(vin, { price, miles });
    });
  }

  return existing;
}

// Sellers who asked to be removed (SuppressedVin, stored uppercase).
async function getSuppressedVins(db: WorkspaceDb, vins: string[]) {
  const suppressed = new Set<string>();
  const upper = [...new Set(vins.map((vin) => vin.toUpperCase()))];

  for (let index = 0; index < upper.length; index += 500) {
    const found = await db.suppressedVin.findMany({
      where: { vin: { in: upper.slice(index, index + 500) } },
      select: { vin: true },
    });
    found.forEach(({ vin }) => suppressed.add(vin));
  }

  return suppressed;
}

/**
 * Rows to write, a hundred at a time, minus sellers who asked to be removed.
 * Each batch is checked right before it's written, so a deletion request
 * handled while a long pull is saving still takes effect for the rest of it.
 */
async function* writableBatches<Row>(db: WorkspaceDb, rows: [vin: string, row: Row][]) {
  for (let index = 0; index < rows.length; index += 100) {
    const batch = rows.slice(index, index + 100);
    const suppressed = await getSuppressedVins(db, batch.map(([vin]) => vin));
    yield batch.filter(([vin]) => !suppressed.has(vin.toUpperCase()));
  }
}

async function saveLeads({ db, workspaceId }: Member, leadsData: PulledLead[]) {
  // One entry per car; a car listed twice in a pull keeps its last listing.
  const pulled = new Map(leadsData.filter((lead) => lead.vin).map((lead) => [lead.vin as string, lead]));
  const existing = await getExistingLeads(db, Array.from(pulled.keys()));
  const newLeads: [string, PulledLead][] = [];
  const changedLeads: [string, { price?: number; miles?: number }][] = [];

  pulled.forEach((lead, vin) => {
    const known = existing.get(vin);
    if (!known) {
      newLeads.push([vin, lead]);
      return;
    }
    // A value the provider left out this time says nothing, so it never overwrites one we have.
    const changes = {
      ...(lead.price && lead.price !== known.price ? { price: lead.price } : {}),
      ...(lead.miles && lead.miles !== known.miles ? { miles: lead.miles } : {}),
    };
    if (Object.keys(changes).length > 0) changedLeads.push([vin, changes]);
  });

  let saved = 0;
  for await (const batch of writableBatches(db, newLeads)) {
    await db.$transaction(batch.map(([, lead]) => db.lead.create({ data: { ...lead, workspaceId } })));
    saved += batch.length;
  }

  // Price drops are the reason to watch a car. Closed deals keep the numbers
  // they closed on, so the count comes from the rows that really changed.
  let updated = 0;
  for await (const batch of writableBatches(db, changedLeads)) {
    const results = await db.$transaction(
      batch.map(([vin, data]) => db.lead.updateMany({ where: { vin, stage: { notIn: TERMINAL_STAGES } }, data }))
    );
    updated += results.reduce((sum, { count }) => sum + count, 0);
  }

  return { saved, updated };
}

export async function POST(request: Request) {
  const member = await requireMember();
  if ("response" in member) return member.response;
  const { db } = member;

  // Each call fans out into many paid Marketcheck requests; keep the ceiling low.
  const ip = clientIp(request.headers);
  if (!rateLimit(`leads-fetch:${ip}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many lead pulls. Try again in a few minutes." },
      { status: 429 }
    );
  }

  if (member.demo) {
    const count = await pullDemoCars(member);
    return NextResponse.json({
      success: true,
      count,
      updated: 0,
      message: count > 0 ? `Pulled ${count} new sample listing${count === 1 ? "" : "s"}.` : "No new sample listings. You've already pulled them all.",
    });
  }

  try {
    let parsedBody: unknown = {};

    try {
      parsedBody = await request.json();
    } catch {
      parsedBody = {};
    }

    const payload = getPayloadValue(parsedBody);
    const limit = clampLimit(payload.limit);
    const makes = normalizeMakes(payload.makes);
    const minPrice = normalizePrice(payload.minPrice);
    const maxPrice = normalizePrice(payload.maxPrice);
    const zipCode = normalizeZip(payload.zipCode);
    const radiusMiles = normalizeRadius(payload.radiusMiles);
    const source = "Marketcheck";
    const { leads: leadsData, issues } = await fetchMarketcheckLeads({
      limit,
      makes,
      minPrice,
      maxPrice,
      zipCode,
      radiusMiles,
    });

    const { saved, updated } = await saveLeads(member, leadsData.slice(0, limit));
    const issueSummary = issues.length > 0
      ? ` Skipped ${issues.length} make${issues.length === 1 ? "" : "s"} due to provider limits/errors.`
      : "";
    const shortfall = leadsData.length < limit ? ` ${source} returned ${leadsData.length} of ${limit} requested.` : "";

    return NextResponse.json({
      success: issues.length === 0 || leadsData.length > 0,
      message: `Pulled ${saved} new listing${saved === 1 ? "" : "s"}${updated > 0 ? ` and updated ${updated} you already had` : ""} from ${source}, within ${radiusMiles} mi of ${zipCode}.${shortfall}${issueSummary}`,
      count: saved,
      updated,
      requested: limit,
      returned: leadsData.length,
      zipCode,
      radiusMiles,
      makes,
      source,
      providerIssues: issues,
    });
  } catch (error) {
    console.error("Error saving leads:", error);
    return NextResponse.json({ error: "Failed to fetch leads" }, { status: 500 });
  }
}
