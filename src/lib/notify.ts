import { SITE_URL } from "@/lib/site";

/**
 * Emails the team that someone asked for access, through Resend. Off unless
 * RESEND_API_KEY and ACCESS_REQUEST_EMAIL are both set. The email says only
 * that a request arrived and links to it, so prospects' details never leave Spotr.
 */
export async function notifyAccessRequest(): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.ACCESS_REQUEST_EMAIL;
  if (!apiKey || !to) return;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // Resend's shared test sender only delivers to the account owner. Set
      // RESEND_FROM to an address on a verified domain to reach anyone else.
      from: process.env.RESEND_FROM || "Spotr <onboarding@resend.dev>",
      to: [to],
      subject: "New Spotr access request",
      text: `Someone asked for access to Spotr.\n\nReview it: ${SITE_URL}/dashboard/requests`,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) throw new Error(`Resend responded ${response.status}`);
}
