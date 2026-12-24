import { NextResponse } from "next/server";
import { requireMember } from "@/lib/auth";
import { demoValuation } from "@/lib/demoCars";
import { findSimilarSold } from "@/lib/marketcheck";
import { isFixtureLead } from "@/lib/opportunity";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { valueFromComparables, type Valuation } from "@/lib/valuation";

export const dynamic = "force-dynamic";

const DEFAULT_ZIP_CODE = "30043";
/** The free plan has 500 calls a month, and pulling listings needs most of them. */
const LOOKUPS_PER_DAY = 25;
const DAY_MS = 24 * 60 * 60 * 1000;

const answer = (valuation: Valuation | null, provider: string) =>
  NextResponse.json(
    { estimate: valuation?.estimate ?? null, comparables: valuation?.used ?? [], provider },
    { headers: { "Cache-Control": "no-store" } }
  );

/** Similar cars for one lead, looked up when someone asks. Nothing here is saved. */
export async function GET(request: Request) {
  const member = await requireMember();
  if ("response" in member) return member.response;

  if (!rateLimit(`comparables:${clientIp(request.headers)}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many lookups. Try again in a few minutes." }, { status: 429 });
  }

  const leadId = new URL(request.url).searchParams.get("leadId");
  if (!leadId) return NextResponse.json({ error: "leadId is required" }, { status: 400 });

  try {
    const lead = await member.db.lead.findUnique({ where: { id: leadId } });
    if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    // Made-up cars exist outside demos too (development fixtures), and there's nothing real to compare them with.
    if (member.demo || isFixtureLead(lead)) return answer(demoValuation(lead.vin), "Sample data");

    const { year, make, model, trim, miles } = lead;
    if (!year || !make || !model || !miles) {
      return NextResponse.json({ error: "This listing is missing its year, model or mileage, so there's nothing to match on." }, { status: 422 });
    }
    const apiKey = process.env.MARKETCHECK_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Marketcheck isn't set up on this server." }, { status: 503 });

    if (!rateLimit("comparables:provider", LOOKUPS_PER_DAY, DAY_MS)) {
      return NextResponse.json({ error: "Today's lookups are used up, to leave enough for pulling listings. Try again tomorrow." }, { status: 429 });
    }

    const { cars, sameTrim } = await findSimilarSold(apiKey, { year, make, model, trim, zip: lead.searchZip ?? DEFAULT_ZIP_CODE });
    const source = `similar cars (${sameTrim ? `all ${trim}` : "any trim"}) that dealers stopped listing in the last 90 days`;
    return answer(valueFromComparables({ year, miles }, cars, source), "Marketcheck");
  } catch (error) {
    // Not the error itself: axios errors carry the request, and with it the API key.
    console.error("Similar car lookup failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Couldn't look up similar cars right now. Please try again." }, { status: 502 });
  }
}
