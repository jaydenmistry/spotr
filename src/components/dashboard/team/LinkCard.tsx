"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, Mail, X } from "lucide-react";
import { INVITE_DAYS, RESET_HOURS } from "@/lib/oneTimeLink";

const CARD: React.CSSProperties = { padding: "18px 20px 20px", marginBottom: 28 };

export interface MadeLink {
  kind: "invite" | "reset";
  email: string;
  url: string;
  /** Whether it took the place of one that was still waiting to be used. */
  replaced: boolean;
  /** The id of whatever made it, where the keyboard goes once this closes. */
  madeFrom: string;
}

const TEXT = {
  invite: {
    name: "Invite link",
    about: `It works once, in the next ${INVITE_DAYS} days.`,
    risk: "whoever uses it first joins your team",
    help: "You won't see it here again, but you can always make a new one.",
    subject: "Join our team on Spotr",
    message: `Here's your link to join our team on Spotr. It works once, in the next ${INVITE_DAYS} days:`,
  },
  reset: {
    name: "Password reset link",
    about: `They can set a new password with it once, in the next ${RESET_HOURS} hours. Their old one works until then.`,
    risk: "whoever uses it gets into their account",
    help: "If it goes to the wrong person, cancel the reset on their row.",
    subject: "Reset your Spotr password",
    message: `Here's your link to set a new Spotr password. It works once, in the next ${RESET_HOURS} hours:`,
  },
} satisfies Record<MadeLink["kind"], Record<string, string>>;

/** The one time a link is shown. Spotr doesn't send it, so this makes that easy to do. */
export function LinkCard({ kind, email, url, replaced, onDone }: Omit<MadeLink, "madeFrom"> & { onDone: () => void }) {
  const text = TEXT[kind];
  const [copied, setCopied] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const copyRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const noteId = useId();

  // It takes the form's place, so the keyboard lands on the next step.
  useEffect(() => copyRef.current?.focus(), []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => {
        setCopied(true);
        setBlocked(false);
      },
      () => {
        linkRef.current?.select();
        setBlocked(true);
      }
    );

  const mail = `mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(`${text.message}\n\n${url}`)}`;

  return (
    <section aria-label={text.name} className="card pop-in" style={{ ...CARD, borderColor: "rgba(var(--tint-rgb), 0.35)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
        <div id={noteId} style={{ flex: 1, minWidth: 0 }}>
          <h2 className="t-headline" style={{ color: "var(--label)", overflowWrap: "anywhere" }}>Send this link to {email}</h2>
          <p className="t-footnote" style={{ color: "var(--label-secondary)", marginTop: 4 }}>
            {text.about} {replaced && "The one made before doesn't work anymore. "}Only send it to them, since {text.risk}. {text.help}
          </p>
        </div>
        <button type="button" onClick={onDone} aria-label="Done with this link" className="pressable hover-fill" style={{ width: 32, height: 32, margin: "-4px -6px 0 0", borderRadius: 999, display: "grid", placeItems: "center", flexShrink: 0, border: "none", background: "transparent", color: "var(--label-secondary)", cursor: "pointer" }}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <input ref={linkRef} readOnly value={url} aria-label={text.name} onFocus={(event) => event.target.select()} className="field" style={{ flex: "1 1 260px", width: "auto", minWidth: 0 }} />
        <button ref={copyRef} type="button" aria-describedby={noteId} onClick={copy} className="btn btn-primary pressable" style={{ minWidth: 116 }}>
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? "Copied" : "Copy link"}
        </button>
        <a href={mail} className="btn btn-secondary pressable"><Mail size={15} aria-hidden="true" /> Email it</a>
      </div>
      <p role="status" className={blocked ? "t-footnote" : "sr-only"} style={blocked ? { marginTop: 10, color: "var(--label-body)" } : undefined}>
        {blocked ? "Your browser didn't allow that. The link is selected, so copy it from there." : copied ? "Link copied" : ""}
      </p>
    </section>
  );
}
