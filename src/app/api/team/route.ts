import { NextResponse } from "next/server";
import { requireAdmin, requireMember } from "@/lib/auth";
import { isRole } from "@/lib/roles";
import { changeRole, loadTeam, removePerson, teamErrorResponse } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Who's on the team. Everyone can see that; only admins also see who's invited. */
export async function GET() {
  const member = await requireMember();
  if ("response" in member) return member.response;

  try {
    return NextResponse.json(await loadTeam(member));
  } catch (error) {
    return teamErrorResponse(error, "loading the team");
  }
}

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if ("response" in admin) return admin.response;

  const { id, role } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof id !== "string" || !isRole(role)) {
    return NextResponse.json({ error: "id and a valid role are required" }, { status: 400 });
  }

  try {
    await changeRole(admin, id, role);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return teamErrorResponse(error, "changing a role");
  }
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if ("response" in admin) return admin.response;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  try {
    return NextResponse.json(await removePerson(admin, id));
  } catch (error) {
    return teamErrorResponse(error, "removing someone from a team");
  }
}
