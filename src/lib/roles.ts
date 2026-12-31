// What someone can do in their own workspace. Running Spotr itself (reading
// prospects' access requests) is separate: that's User.operator, which the seed
// gives to ADMIN_EMAIL's account and takes from any other.
export const ROLES = ["admin", "member"] as const;
export type Role = (typeof ROLES)[number];

/** Shown where someone picks a role. */
export const ROLE_INFO: Record<Role, { label: string; one: string; about: string }> = {
  member: { label: "Member", one: "a member", about: "Members can claim and work any car, hand cars to a teammate, pull listings, and change the buy box." },
  admin: { label: "Admin", one: "an admin", about: "Admins can also reassign someone else's car, and manage the team." },
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** A role read from the database, where it's plain text. Anything unknown gets the fewest rights. */
export function toRole(value: unknown): Role {
  return isRole(value) ? value : "member";
}

export function isAdmin(role: unknown): boolean {
  return role === "admin";
}

/** Dashboard pages for the people who run Spotr. Nav hides them for everyone else; the API enforces it. */
export const OPERATOR_ONLY_PATHS: readonly string[] = ["/dashboard/requests"];

export function isOperatorOnlyPath(href: string): boolean {
  return OPERATOR_ONLY_PATHS.includes(href);
}
