"use client";

import { useState } from "react";
import axios from "axios";
import { FormError } from "@/components/ui/FormError";
import { describeTeamEvent, TEAM_HISTORY_DAYS, type TeamHistoryPage } from "@/lib/teamHistory";

const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** What happened to the team, newest first. Admins get all of it, everyone else what's about them. */
export function TeamHistory({ newest, reader, everyone }: { newest: TeamHistoryPage; reader: string; everyone: boolean }) {
  const [older, setOlder] = useState<TeamHistoryPage>({ entries: [], more: newest.more });
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const entries = [...newest.entries, ...older.entries];
  if (entries.length === 0) return null;

  const showOlder = async () => {
    if (state === "loading") return;
    setState("loading");
    try {
      const { data } = await axios.get<TeamHistoryPage>("/api/team/history", { params: { before: entries[entries.length - 1].id } });
      setOlder((shown) => ({ entries: [...shown.entries, ...data.entries], more: data.more }));
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  const title = everyone ? "Recent changes" : "Changes to your account";
  return (
    <section aria-label={title} className="card" style={{ marginBottom: 28, overflow: "hidden" }}>
      <h2 className="t-headline" style={{ padding: "16px 20px 2px", color: "var(--label)" }}>{title}</h2>
      <p className="t-footnote" style={{ padding: "0 20px 12px", color: "var(--label-secondary)" }}>Kept for {TEAM_HISTORY_DAYS} days. Nobody can change or delete these.</p>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id} style={{ listStyle: "none", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "2px 16px", padding: "10px 20px", borderTop: "1px solid var(--separator)", fontSize: 14, color: "var(--label-body)" }}>
            <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{describeTeamEvent(entry, reader)}</span>
            <time dateTime={entry.at} className="t-footnote tabular" style={{ color: "var(--label-secondary)" }}>{when.format(new Date(entry.at))}</time>
          </li>
        ))}
      </ul>
      {older.more && (
        <div style={{ padding: "8px 12px 10px", borderTop: "1px solid var(--separator)" }}>
          <button type="button" aria-disabled={state === "loading"} onClick={() => void showOlder()} className="btn btn-sm btn-plain pressable">
            {state === "loading" ? "Loading…" : "Show older"}
          </button>
          <FormError message={state === "failed" ? "Couldn't load more. Check your connection and try again." : null} />
        </div>
      )}
    </section>
  );
}
