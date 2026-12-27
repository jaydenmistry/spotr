import { NextResponse } from "next/server";
import { requireOperator } from "@/lib/auth";
import { sendTestEmail } from "@/lib/notify";
import { rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/** Sends one email to the address that gets access request alerts, and says exactly what went wrong if it can't. */
export async function POST() {
  const operator = await requireOperator();
  if ("response" in operator) return operator.response;
  if (!rateLimit("test-email", 5, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "That's enough test emails for now. Try again in a few minutes." }, { status: 429 });
  }

  try {
    const to = await sendTestEmail();
    if (!to) {
      return NextResponse.json(
        { error: "Email alerts are off: this server doesn't have RESEND_API_KEY and ACCESS_REQUEST_EMAIL. If you just added them, redeploy so it picks them up." },
        { status: 503 }
      );
    }
    return NextResponse.json({ to });
  } catch (error) {
    console.error("Test email failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't reach Resend." }, { status: 503 });
  }
}
