"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { ChevronDown, UserPlus } from "lucide-react";
import { useDialogFocus } from "@/components/ui/useDialogFocus";
import { isMadeUp, personName } from "@/lib/demoTeam";
import { assignToggle, type Viewer } from "@/lib/leadAssignee";
import { spring } from "@/lib/motion";
import { isAdmin } from "@/lib/roles";
import type { Teammates } from "./useTeammates";

const PICKER_WIDTH = 280;
/** Enough for a few people. Any closer to the bottom of the screen and it opens upward. */
const PICKER_ROOM = 280;
const GAP = 6;
const EDGE = 12;

/** Next to the button, on the side with room, and never past the edge of the screen. */
function placeBy(button: DOMRect): React.CSSProperties {
  const left = Math.max(EDGE, Math.min(button.left, window.innerWidth - PICKER_WIDTH - EDGE));
  const [above, below] = [button.top - GAP - EDGE, window.innerHeight - button.bottom - GAP - EDGE];
  return below >= PICKER_ROOM || below >= above
    ? { left, top: button.bottom + GAP, maxHeight: below, transformOrigin: "top left" }
    : { left, bottom: window.innerHeight - button.top + GAP, maxHeight: above, transformOrigin: "bottom left" };
}

/** Claims or releases a car in one click. The arrow beside it gives the car to someone else. */
export function AssignButton({ assignedTo, viewer, teammates, busy, onAssign }: {
  /** Who has the car now. */
  assignedTo: string | null | undefined;
  viewer: Viewer;
  teammates?: Teammates;
  busy: boolean;
  /** Without a teammate, the viewer is the one taking it or letting it go. */
  onAssign: (action: "assign" | "unassign", teammateId?: string) => void;
}) {
  const assign = assignToggle(assignedTo, viewer);
  const canChange = assign !== null;
  const others = teammates?.people.filter(({ email }) => email !== assignedTo) ?? [];
  const split = others.length > 0;
  /** Where the picker is, while it's open. */
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  const [gaveTo, setGaveTo] = useState<string | null>(null);
  const given = gaveTo !== null && gaveTo === assignedTo;
  const buttonsRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);

  // Giving a car away can take the arrow with it, or both buttons if it can't
  // be changed anymore. The keyboard moves to the first button that's left.
  useEffect(() => {
    if (given && document.activeElement === document.body) (buttonsRef.current ?? statusRef.current?.parentElement)?.querySelector("button")?.focus();
  }, [given, canChange, split]);

  const mine = assign?.action === "unassign" ? { color: "var(--blue)", background: "rgba(var(--blue-rgb), 0.12)", borderColor: "transparent" } : undefined;

  // Busy buttons ignore clicks instead of being disabled, which would drop the keyboard's place.
  return (
    <>
      {assign && (
        <div ref={buttonsRef} style={{ display: "inline-flex", gap: 2, opacity: busy ? 0.45 : undefined }}>
          <button
            type="button"
            aria-disabled={busy}
            onClick={() => !busy && onAssign(assign.action)}
            className="btn btn-sm btn-secondary pressable"
            style={{ ...mine, ...(split && { borderRadius: "999px 4px 4px 999px" }) }}
          >
            <UserPlus style={{ width: 14, height: 14 }} aria-hidden="true" />
            {assign.label}
          </button>
          {split && (
            <button
              type="button"
              aria-disabled={busy}
              aria-label="Assign to someone else"
              aria-haspopup="dialog"
              aria-expanded={place !== null}
              onClick={() => {
                if (busy || !buttonsRef.current) return;
                teammates?.refresh();
                setPlace(placeBy(buttonsRef.current.getBoundingClientRect()));
              }}
              className="btn btn-sm btn-secondary pressable"
              style={{ ...mine, padding: "0 9px 0 7px", borderRadius: "4px 999px 999px 4px" }}
            >
              <ChevronDown style={{ width: 14, height: 14 }} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {place && canChange && split && (
        <TeamPicker
          place={place}
          people={others}
          note={isAdmin(viewer?.role) ? undefined : `Once you pick someone, only they or an admin can reassign it.${others.some(({ email }) => isMadeUp(email)) ? " In this demo, that means it stays with them." : ""}`}
          onClose={() => setPlace(null)}
          onPick={({ id, email }) => {
            setPlace(null);
            setGaveTo(email);
            onAssign("assign", id);
          }}
        />
      )}
      <span ref={statusRef} role="status" className="sr-only">{given ? `Assigned to ${personName(gaveTo)}` : ""}</span>
    </>
  );
}

function TeamPicker({ place, people, note, onPick, onClose }: {
  place: React.CSSProperties;
  people: Teammates["people"];
  note?: string;
  onPick: (person: Teammates["people"][number]) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const noteId = useId();
  useDialogFocus(panelRef, onClose, firstRef);

  // Holds the page still, so this never drifts away from its button. An open
  // dossier already does that, and has to be the one to undo it.
  const onResize = useEffectEvent(onClose);
  useEffect(() => {
    const { overflow } = document.body.style;
    const close = () => onResize();
    window.addEventListener("resize", close);
    if (overflow !== "hidden") document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("resize", close);
      if (overflow !== "hidden") document.body.style.overflow = overflow;
    };
  }, []);

  /** Arrow keys go up and down the list. Tab does too, like in any dialog. */
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("li button"));
    const current = rows.indexOf(document.activeElement as HTMLElement);
    const last = rows.length - 1;
    const next = { ArrowDown: current === last ? 0 : current + 1, ArrowUp: current < 1 ? last : current - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    rows[next].focus();
  };

  // On top of everything, since a card or the dossier would cut it off.
  return createPortal(
    <>
      <div aria-hidden="true" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 80 }} />
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={note ? noteId : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={spring.snappy}
        style={{
          ...place,
          position: "fixed",
          zIndex: 80,
          width: PICKER_WIDTH,
          overflowY: "auto",
          overscrollBehavior: "contain",
          padding: 6,
          borderRadius: "var(--radius-lg)",
          border: "1px solid var(--separator-strong)",
          background: "var(--bg-elevated)",
          boxShadow: "var(--shadow-lg)",
          outline: "none",
        }}
      >
        <p id={titleId} className="t-eyebrow" style={{ padding: "8px 10px 6px", color: "var(--label-secondary)" }}>Assign to</p>
        {note && <p id={noteId} className="t-caption" style={{ padding: "0 10px 8px", color: "var(--label-secondary)" }}>{note}</p>}
        <ul>
          {people.map((person, index) => (
            <li key={person.id} style={{ listStyle: "none" }}>
              <button
                ref={index === 0 ? firstRef : undefined}
                type="button"
                onClick={() => onPick(person)}
                className="hover-fill"
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 44, padding: "6px 10px", border: "none", borderRadius: "var(--radius-sm)", outlineOffset: -2, background: "transparent", color: "var(--label)", textAlign: "left", cursor: "pointer" }}
              >
                <span aria-hidden="true" style={{ display: "grid", placeItems: "center", width: 28, height: 28, flexShrink: 0, borderRadius: 999, fontSize: 12, fontWeight: 700, color: "var(--tint-text)", background: "rgba(var(--tint-rgb), 0.14)" }}>
                  {personName(person.email)[0].toUpperCase()}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", overflowWrap: "anywhere", fontSize: 14, fontWeight: 500, lineHeight: 1.3 }}>{personName(person.email)}</span>
                  <span className="t-caption" style={{ display: "block", color: "var(--label-body)" }}>
                    {isMadeUp(person.email) && "Made up · "}
                    {person.openCars === 0 ? "No open cars" : `${person.openCars} open car${person.openCars === 1 ? "" : "s"}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {/* For screen readers on a phone, which have no Escape key and can't tap outside. */}
        <button type="button" tabIndex={-1} onClick={onClose} className="sr-only">Close</button>
      </motion.div>
    </>,
    document.body
  );
}
