import { NextResponse } from "next/server";
import { isAdminNow, requireMember } from "@/lib/auth";
import { loadHistory, teamErrorResponse } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Older entries of the team's history than `before`. Admins get everyone's, everyone else their own. */
export async function GET(request: Request) {
  const member = await requireMember();
  if ("response" in member) return member.response;

  const before = new URL(request.url).searchParams.get("before") ?? undefined;
  try {
    return NextResponse.json(await loadHistory(member, await isAdminNow(member.id), undefined, before));
  } catch (error) {
    return teamErrorResponse(error, "loading team history");
  }
}
