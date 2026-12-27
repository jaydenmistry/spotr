import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/jsonBody";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { openInvite, teamErrorResponse } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Public: what an invite is for. A POST, so the token travels in the body and never in a URL that gets logged. */
export async function POST(request: Request) {
  if (!rateLimit(`invite-open:${clientIp(request.headers)}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a few minutes." }, { status: 429 });
  }
  const read = await readJsonBody(request);
  if ("response" in read) return read.response;

  try {
    return NextResponse.json(await openInvite(String(read.body.token ?? "")));
  } catch (error) {
    return teamErrorResponse(error, "opening an invite");
  }
}
