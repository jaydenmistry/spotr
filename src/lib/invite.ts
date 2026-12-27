// What the invite page and its API agree on. No database, so the browser can use it too.
import type { Role } from "@/lib/roles";
import { passwordProblem } from "../../prisma/passwordPolicy.js";

export const INVITE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What someone sees when they open their link. */
export interface InviteDetails {
  email: string;
  role: Role;
  invitedBy: string;
}

/**
 * The secret goes after the #. Browsers never send that part to a server, so it
 * stays out of access logs, link previews, analytics and Referer headers.
 */
export function inviteLink(origin: string, token: string): string {
  return `${origin}/invite#${token}`;
}

export function tokenFromHash(hash: string): string {
  return hash.replace(/^#/, "");
}

/** "in 6 days": when a link stops working. */
export function expiresLabel(expiresAt: string | Date, now = new Date()): string {
  const days = Math.max(1, Math.round((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS));
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

/** bcrypt ignores everything past 72 bytes, so a longer password would be weaker than it looks. */
const MAX_PASSWORD_BYTES = 72;

/** Why someone can't use this password, in words for them, or null if they can. */
export function newPasswordError(password: string, email: string): string | null {
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) return `Keep it to ${MAX_PASSWORD_BYTES} characters or fewer.`;
  const problem = passwordProblem(password, email);
  return problem && `Your password ${problem}.`;
}
