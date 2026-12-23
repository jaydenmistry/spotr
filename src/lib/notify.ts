import { rateLimit } from "@/lib/rateLimit";
import { SITE_URL } from "@/lib/site";

/** Every email links to the same inbox, so a burst of requests only needs a few. */
const MAX_EMAILS_PER_HOUR = 4;

/** Null until RESEND_API_KEY and ACCESS_REQUEST_EMAIL are both set. */
function emailSettings() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to = process.env.ACCESS_REQUEST_EMAIL?.trim();
  if (!apiKey || !to) return null;
  // Resend's shared test sender only delivers to the account owner. Set
  // RESEND_FROM to an address on a verified domain to reach anyone else.
  return { apiKey, to, from: process.env.RESEND_FROM?.trim() || "Spotr <onboarding@resend.dev>" };
}

async function send({ apiKey, to, from }: NonNullable<ReturnType<typeof emailSettings>>, subject: string, text: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const { message } = (await response.json().catch(() => ({}))) as { message?: string };
    throw new Error(`Resend responded ${response.status}${message ? `: ${message}` : ""}`);
  }
}

/**
 * Emails the team that someone asked for access, through Resend, if that's set
 * up. The email says only that a request arrived and links to it, so prospects'
 * details never leave Spotr.
 */
export async function notifyAccessRequest(): Promise<void> {
  const settings = emailSettings();
  if (!settings) return;
  if (!rateLimit("access-request-email", MAX_EMAILS_PER_HOUR, 60 * 60 * 1000)) return;
  await send(settings, "New Spotr access request", `Someone asked for access to Spotr.\n\nReview it: ${SITE_URL}/dashboard/requests`);
}

/** For the admin's "Send a test email" button. Returns where it went, or null if email isn't set up. */
export async function sendTestEmail(): Promise<string | null> {
  const settings = emailSettings();
  if (!settings) return null;
  await send(settings, "Spotr email is working", `This is the address that hears about new access requests.\n\nSee them: ${SITE_URL}/dashboard/requests`);
  return settings.to;
}
