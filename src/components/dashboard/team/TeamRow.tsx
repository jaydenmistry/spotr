"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { FormError } from "@/components/ui/FormError";
import { spring } from "@/lib/motion";

export interface RowAction {
  label: string;
  /** For the page to bring the keyboard back to this button later. */
  id?: string;
  /** Resolves to what went wrong, or null once it worked. */
  run: () => Promise<string | null>;
  /** Asked first, when it affects more than this row shows. */
  confirm?: { question: string; label: string };
  /** Takes something away for good, so it's shown in red. */
  danger?: boolean;
  /** The page moves the keyboard somewhere else when this works, like when the row goes away. */
  movesFocus?: boolean;
}

/** One person, or one invite, and what an admin can do about it. */
export function TeamRow({ icon, name, tag, detail, note, actions = [] }: { icon: React.ReactNode; name: string; tag?: string; detail: string; note?: string; actions?: RowAction[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The action waiting for an answer, by its place in the row. */
  const [asking, setAsking] = useState<number | null>(null);
  const neverMindRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const question = asking === null ? undefined : actions[asking]?.confirm;

  /** The button the keyboard goes back to once the question is gone. */
  const returnTo = useRef<number | null>(null);

  // The question and the buttons replace each other, so the keyboard has to
  // follow. An effect, because by then whichever is next is really there.
  useEffect(() => {
    if (asking !== null) neverMindRef.current?.focus();
    else if (returnTo.current !== null) actionsRef.current?.querySelectorAll<HTMLButtonElement>("button")[returnTo.current]?.focus();
    returnTo.current = null;
  }, [asking]);

  const close = (index: number, keepFocus: boolean) => {
    returnTo.current = keepFocus ? index : null;
    setAsking(null);
  };

  // Busy buttons ignore clicks instead of being disabled, which would drop the keyboard's place.
  const run = async (index: number) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await actions[index].run();
    setBusy(false);
    setError(problem);
    close(index, Boolean(problem) || !actions[index].movesFocus);
  };

  const neverMind = () => {
    if (!busy && asking !== null) close(asking, true);
  };

  return (
    <motion.li
      exit={{ opacity: 0, height: 0 }}
      transition={spring.smooth}
      style={{ overflow: "hidden", listStyle: "none", borderTop: "1px solid var(--separator)", opacity: busy ? 0.6 : 1 }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 14px", padding: "13px 20px" }}>
        <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 999, flexShrink: 0, display: "grid", placeItems: "center", fontSize: 14, fontWeight: 700, color: "var(--tint-text)", background: "rgba(var(--tint-rgb), 0.14)" }}>
          {icon}
        </span>
        <div style={{ flex: "1 1 160px", minWidth: 0 }}>
          <p style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px", fontSize: 15, fontWeight: 600, color: "var(--label)" }}>
            <span style={{ overflowWrap: "anywhere", minWidth: 0 }}>{name}</span>
            {tag && <span style={{ fontSize: 11, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "var(--fill)", color: "var(--label-secondary)" }}>{tag}</span>}
          </p>
          <p className="t-footnote" style={{ color: "var(--label-secondary)", marginTop: 1 }}>{detail}</p>
          {note && <p className="t-footnote" style={{ color: "var(--label-secondary)", marginTop: 1, overflowWrap: "anywhere" }}>{note}</p>}
        </div>
        {asking !== null && question ? (
          <div role="group" aria-label={`${name}: ${question.question}`} className="pop-in" onKeyDown={(event) => event.key === "Escape" && neverMind()} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, maxWidth: "100%" }}>
            <span className="t-footnote" style={{ color: "var(--label-body)" }}>{question.question}</span>
            <button type="button" aria-disabled={busy} onClick={() => void run(asking)} className={`btn btn-sm pressable ${actions[asking].danger ? "btn-destructive" : "btn-primary"}`}>{question.label}</button>
            {/* Not "Cancel", which would sit right next to "Cancel invite". */}
            <button ref={neverMindRef} type="button" aria-disabled={busy} onClick={neverMind} className="btn btn-sm btn-secondary pressable">Never mind</button>
          </div>
        ) : (
          actions.length > 0 && (
            <div ref={actionsRef} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {actions.map((action, index) => (
                <button
                  // "Make admin" turning into "Make member" is still the same button.
                  key={index}
                  id={action.id}
                  type="button"
                  aria-disabled={busy}
                  aria-label={`${action.label}: ${name}`}
                  onClick={() => (action.confirm ? setAsking(index) : void run(index))}
                  className={`btn btn-sm pressable ${action.danger ? "hover-danger" : "btn-secondary"}`}
                  style={action.danger ? { color: "var(--label-secondary)" } : undefined}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )
        )}
      </div>
      <div style={{ padding: error ? "0 20px 14px" : 0 }}>
        <FormError message={error} />
      </div>
    </motion.li>
  );
}
