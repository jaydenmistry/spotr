import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { parseEmail } from "@/lib/email";
import { rateLimit } from "@/lib/rateLimit";
import { isRole } from "@/lib/roles";
import { cancelInvite, createInvite, teamErrorResponse } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Invites someone, or replaces the link they were sent. The answer is the only time the token is ever shown. */
export async function POST(request: Request) {
  const admin = await requireAdmin();
  if ("response" in admin) return admin.response;
  if (!rateLimit(`invites:${admin.workspaceId}`, 40, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "That's a lot of invites for one hour. Try again a bit later." }, { status: 429 });
  }

  const { email, role } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const address = parseEmail(email);
  if (!address) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (!isRole(role)) return NextResponse.json({ error: "Choose a role." }, { status: 400 });

  try {
    return NextResponse.json({ email: address, token: await createInvite(admin, address, role) }, { status: 201 });
  } catch (error) {
    return teamErrorResponse(error, "creating an invite");
  }
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if ("response" in admin) return admin.response;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  try {
    await cancelInvite(admin, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return teamErrorResponse(error, "cancelling an invite");
  }
}
