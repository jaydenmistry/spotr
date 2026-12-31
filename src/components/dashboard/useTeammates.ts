"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import type { Viewer } from "@/lib/leadAssignee";
import type { Team } from "@/lib/team";

/** Everyone else in the workspace, for handing them a car. */
export interface Teammates {
  /** Empty until they've loaded, and for someone who works alone. */
  people: Team["people"];
  /** Reads them again, since how many cars each one has changes with every hand-over. */
  refresh: () => void;
}

export function useTeammates(viewer: Viewer): Teammates {
  const [people, setPeople] = useState<Team["people"]>([]);
  // Each demo has one person in it.
  const alone = !viewer || viewer.demo === true;

  const refresh = useCallback(() => {
    axios
      .get<Team>("/api/team")
      .then(({ data }) => setPeople(data.people.filter((person) => !person.you)))
      .catch((error) => console.error("Failed to load the team", error));
  }, []);

  useEffect(() => {
    if (!alone) refresh();
  }, [alone, refresh]);

  return { people, refresh };
}
