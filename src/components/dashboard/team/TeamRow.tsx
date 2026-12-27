"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { spring } from "@/lib/motion";

interface RowAction {
  label: string;
  run: () => Promise<void>;
  /** Asked before anything that can't be taken back. */
  confirm?: { question: string; label: string };
}

/** One person, or one invite, and what an admin can do about it. */
export function TeamRow({ icon, name, tag, detail, actions = [] }: { icon: React.ReactNode; name: string; tag?: string; detail: string; actions?: RowAction[] }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<RowAction | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  // The question replaces the buttons, so the keyboard goes to the safe answer.
  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  // Busy buttons ignore clicks instead of being disabled, which would drop the keyboard's place.
  const run = async (action: RowAction) => {
    if (busy) return;
    setBusy(true);
    await action.run();
    setBusy(false);
    setAsking(null);
  };

  const cancel = () => {
    setAsking(null);
    requestAnimationFrame(() => actionsRef.current?.querySelector<HTMLButtonElement>("button:last-of-type")?.focus());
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
            <span style={{ overflowWrap: "anywhere" }}>{name}</span>
            {tag && <span style={{ fontSize: 11, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "var(--fill)", color: "var(--label-secondary)" }}>{tag}</span>}
          </p>
          <p className="t-footnote" style={{ color: "var(--label-secondary)", marginTop: 1 }}>{detail}</p>
        </div>
        {asking?.confirm ? (
          <div role="group" aria-label={asking.confirm.question} className="pop-in" onKeyDown={(event) => event.key === "Escape" && cancel()} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span className="t-footnote" style={{ color: "var(--label-body)" }}>{asking.confirm.question}</span>
            <button type="button" aria-disabled={busy} onClick={() => void run(asking)} className="btn btn-sm btn-destructive pressable">{asking.confirm.label}</button>
            <button ref={cancelRef} type="button" onClick={cancel} className="btn btn-sm btn-secondary pressable">Cancel</button>
          </div>
        ) : (
          actions.length > 0 && (
            <div ref={actionsRef} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {actions.map((action, index) => (
                <button
                  // "Make admin" turning into "Make member" is still the same button.
                  key={index}
                  type="button"
                  aria-disabled={busy}
                  aria-label={`${action.label}: ${name}`}
                  onClick={() => (action.confirm ? setAsking(action) : void run(action))}
                  className={`btn btn-sm pressable ${action.confirm ? "hover-danger" : "btn-secondary"}`}
                  style={action.confirm ? { color: "var(--label-secondary)" } : undefined}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </motion.li>
  );
}
