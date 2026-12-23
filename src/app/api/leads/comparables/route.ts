import { NextResponse } from "next/server";
import { requireMember } from "@/lib/auth";
import { demoValuation } from "@/lib/demoCars";
import { findSimilarSold } from "@/lib/marketcheck";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { valueFromComparables, type Valuation } from "@/lib/valuation";

export const dynamic = "force-dynamic";

const DEFAULT_ZIP_CODE = "30043";

const answer = (valuation: Valuation | null, provider: string) =>
  NextResponse.json({ estimate: valuation?.estimate ?? null, comparables: valuation?.used ?? [], provider });

/** Similar cars for one lead, looked up when someone asks. Nothing here is saved. */
export async function GET(request: Request) {
  const member = await requireMember();
  if ("response" in member) return member.response;

  // Each lookup for a real car is one of a few hundred metered calls a month.
  if (!rateLimit(`comparables:${clientIp(request.headers)}`, member.demo ? 60 : 15, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many lookups. Try again in a few minutes." }, { status: 429 });
  }

  const leadId = new URL(request.url).searchParams.get("leadId");
  if (!leadId) return NextResponse.json({ error: "leadId is required" }, { status: 400 });

  try {
    const lead = await member.db.lead.findUnique({ where: { id: leadId } });
    if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    if (member.demo) return answer(demoValuation(lead.vin), "Sample data");

    const { year, make, model, trim, miles } = lead;
    if (!year || !make || !model || !miles) {
      return NextResponse.json({ error: "This listing is missing its year, model or mileage, so there's nothing to match on." }, { status: 422 });
    }
    const apiKey = process.env.MARKETCHECK_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Marketcheck isn't set up on this server." }, { status: 503 });

    const similar = await findSimilarSold(apiKey, { year, make, model, trim, zip: lead.searchZip ?? DEFAULT_ZIP_CODE });
    return answer(valueFromComparables({ year, miles }, similar, "similar cars that left dealers' lots in the last 90 days"), "Marketcheck");
  } catch (error) {
    // Not the error itself: axios errors carry the request, and with it the API key.
    console.error("Similar car lookup failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Couldn't look up similar cars right now. Please try again." }, { status: 502 });
  }
}
