// Who's in a demo: the visitor, and two made-up teammates, so there's someone
// to hand a car to. Safe for the browser; src/lib/demo.ts makes their accounts.
import type { Role } from "./roles";

export const DEMO_TEAM = {
  visitor: { name: "Demo visitor", role: "member" },
  alex: { name: "Alex", role: "admin" },
  jordan: { name: "Jordan", role: "member" },
} satisfies Record<string, { name: string; role: Role }>;

export type DemoPerson = keyof typeof DEMO_TEAM;

/** No two accounts can share an address, so everyone in a demo has one made from its workspace's id. */
export const demoEmail = (who: DemoPerson, workspaceId: string) => `${who}-${workspaceId.slice(-8)}@demo.invalid`;

function demoPerson(email: string): DemoPerson | null {
  const who = /^([a-z]+)-\w{8}@demo\.invalid$/.exec(email)?.[1];
  return who && Object.hasOwn(DEMO_TEAM, who) ? (who as DemoPerson) : null;
}

/** What someone is called on screen: you, or their address. In a demo that would mean nothing to anyone, so people have names there. */
export function personName(email: string, you?: string | null): string {
  if (email === you) return "You";
  const who = demoPerson(email);
  return who ? DEMO_TEAM[who].name : email;
}

/** One of the demo's teammates, who aren't real. */
export function isMadeUp(email: string): boolean {
  const who = demoPerson(email);
  return who !== null && who !== "visitor";
}
