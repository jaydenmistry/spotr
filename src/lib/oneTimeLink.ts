// What the pages behind a one-time link (an invite, or a password reset) and
// their APIs agree on. No database, so the browser can use it too.
import type { Role } from "@/lib/roles";
import { passwordProblem } from "../../prisma/passwordPolicy.js";

export const INVITE_DAYS = 7;
/** Shorter than an invite's, because it opens an account that already has something in it. */
export const RESET_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

/** What someone sees when they open an invite. */
export interface InviteDetails {
  email: string;
  role: Role;
  invitedBy: string;
}

/** What someone sees when they open a reset link. */
export interface ResetDetails {
  email: string;
  madeBy: string;
  /** Links they made for other people, which stop working along with their old password. */
  linksMade: number;
}

/**
 * The secret goes after the #. Browsers never send that part to a server, so it
 * stays out of access logs, link previews, analytics and Referer headers.
 */
export function oneTimeLink(origin: string, page: "invite" | "reset", token: string): string {
  return `${origin}/${page}#${token}`;
}

export function tokenFromHash(hash: string): string {
  return hash.replace(/^#/, "");
}

/** "in 6 days", or "in 5 hours" once it's close: when a link stops working. */
export function expiresLabel(expiresAt: string | Date, now = new Date()): string {
  const hours = Math.max(1, Math.round((new Date(expiresAt).getTime() - now.getTime()) / HOUR_MS));
  const [count, unit] = hours <= 36 ? [hours, "hour"] : [Math.round(hours / 24), "day"];
  return `in ${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** bcrypt ignores everything past 72 bytes, so a longer password would be weaker than it looks. */
const MAX_PASSWORD_BYTES = 72;

/** Why someone can't use this password, in words for them, or null if they can. */
export function newPasswordError(password: string, email: string): string | null {
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) return `Keep it to ${MAX_PASSWORD_BYTES} characters or fewer.`;
  const problem = passwordProblem(password, email);
  return problem && `Your password ${problem}.`;
}
