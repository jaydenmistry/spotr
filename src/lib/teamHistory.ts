// The record of what happened to a team, and who did it. No database, so the page can use it too.
import { ROLE_INFO, type Role } from "@/lib/roles";

/** How long an entry stays (stated on /privacy). */
export const TEAM_HISTORY_DAYS = 90;

export type TeamEventType = "joined" | "role_changed" | "password_reset" | "removed";

export interface TeamEventEntry {
  id: string;
  type: TeamEventType;
  /** Whoever did it, or made the link that did. */
  actor: string;
  person: string;
  role: Role;
  at: string;
}

/** Newest first. `more` means there are older ones to ask for. */
export interface TeamHistoryPage {
  entries: TeamEventEntry[];
  more: boolean;
}

/** One entry as a sentence, for whoever is reading it. */
export function describeTeamEvent({ type, actor, person, role }: Pick<TeamEventEntry, "type" | "actor" | "person" | "role">, reader: string): string {
  const subject = (email: string) => (email === reader ? "You" : email);
  const object = (email: string) => (email === reader ? "you" : email);
  switch (type) {
    case "joined":
      return `${subject(person)} joined as ${ROLE_INFO[role].one}, invited by ${object(actor)}`;
    case "role_changed":
      return `${subject(actor)} made ${object(person)} ${ROLE_INFO[role].one}`;
    // Says whose link it was, not who used it, because that's all anyone can know.
    case "password_reset":
      return `${person === reader ? "Your" : `${person}'s`} password was reset with a link from ${object(actor)}`;
    case "removed":
      return `${subject(actor)} removed ${object(person)}`;
  }
}
