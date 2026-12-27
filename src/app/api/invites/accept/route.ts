import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/jsonBody";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { acceptInvite, teamErrorResponse } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Public: sets a password and creates the account the invite is for. The link is the proof, so it only works once. */
export async function POST(request: Request) {
  // Roomy enough for a whole desk joining from one office.
  if (!rateLimit(`invite-accept:${clientIp(request.headers)}`, 30, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait 15 minutes." }, { status: 429 });
  }
  const read = await readJsonBody(request);
  if ("response" in read) return read.response;

  try {
    const { token, password } = read.body;
    return NextResponse.json(await acceptInvite(String(token ?? ""), typeof password === "string" ? password : ""), { status: 201 });
  } catch (error) {
    return teamErrorResponse(error, "accepting an invite");
  }
}
