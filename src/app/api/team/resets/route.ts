import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { cancelReset, createReset, teamErrorResponse } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Makes a link a teammate can set a new password with. The answer is the only time its token is ever shown. */
export async function POST(request: Request) {
  const admin = await requireAdmin();
  if ("response" in admin) return admin.response;

  const { id } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof id !== "string") return NextResponse.json({ error: "id is required" }, { status: 400 });

  try {
    return NextResponse.json(await createReset(admin, id), { status: 201 });
  } catch (error) {
    return teamErrorResponse(error, "making a password reset link");
  }
}

/** Stops the link they have from working. `id` is the person's. */
export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if ("response" in admin) return admin.response;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  try {
    await cancelReset(admin, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return teamErrorResponse(error, "cancelling a password reset link");
  }
}
