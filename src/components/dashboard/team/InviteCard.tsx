"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, Mail, X } from "lucide-react";
import { FormError } from "@/components/ui/FormError";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { INVITE_DAYS } from "@/lib/invite";
import { ROLES, ROLE_INFO, type Role } from "@/lib/roles";

const CARD: React.CSSProperties = { padding: "18px 20px 20px", marginBottom: 28 };
// Roles are listed from the most common one up.
const ROLE_CHOICES = [...ROLES].reverse().map((role) => ({ value: role, label: ROLE_INFO[role].label }));

export const INVITE_EMAIL_ID = "invite-email";

/** Makes a link for one person. `onCreate` returns what went wrong, or null once it worked. */
export function InviteForm({ onCreate }: { onCreate: (email: string, role: Role) => Promise<string | null> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errorId = useId();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setError(await onCreate(email, role));
    setBusy(false);
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Invite someone" className="card" style={CARD}>
      <h2 className="t-headline" style={{ color: "var(--label)", marginBottom: 14 }}>Invite someone</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="t-footnote" style={{ fontWeight: 600, color: "var(--label-secondary)" }}>Work email</span>
          <input id={INVITE_EMAIL_ID} type="email" autoComplete="off" autoCapitalize="none" className="field" value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 14px" }}>
          <SegmentedControl ariaLabel="Role" value={role} onChange={setRole} segments={ROLE_CHOICES} />
          <p aria-live="polite" className="t-footnote" style={{ flex: "1 1 240px", color: "var(--label-secondary)" }}>{ROLE_INFO[role].about}</p>
          <button type="submit" disabled={busy} className="btn btn-primary pressable">
            {busy ? "Creating…" : "Create invite link"}
          </button>
        </div>
      </div>
      <div style={{ marginTop: error ? 12 : 0 }}>
        <FormError id={errorId} message={error} />
      </div>
    </form>
  );
}

/** The one time a link is shown. Spotr doesn't send it, so this makes that easy to do. */
export function InviteLink({ email, link, onDone }: { email: string; link: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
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
    navigator.clipboard.writeText(link).then(
      () => setCopied(true),
      // No permission: leave it selected, ready for a normal copy.
      () => linkRef.current?.select()
    );

  const message = `Here's your link to join our team on Spotr. It works once, in the next ${INVITE_DAYS} days:\n\n${link}`;
  const mail = `mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent("Join our team on Spotr")}&body=${encodeURIComponent(message)}`;

  return (
    <section aria-label="Invite link" className="card pop-in" style={{ ...CARD, borderColor: "rgba(var(--tint-rgb), 0.35)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
        <div id={noteId} style={{ flex: 1, minWidth: 0 }}>
          <h2 className="t-headline" style={{ color: "var(--label)", overflowWrap: "anywhere" }}>Send this link to {email}</h2>
          <p className="t-footnote" style={{ color: "var(--label-secondary)", marginTop: 4 }}>
            It works once, in the next {INVITE_DAYS} days. Only send it to them, since whoever uses it first joins your team. You won&apos;t see it here again, but you can always make a new one.
          </p>
        </div>
        <button type="button" onClick={onDone} aria-label="Done with this link" className="pressable hover-fill" style={{ width: 32, height: 32, margin: "-4px -6px 0 0", borderRadius: 999, display: "grid", placeItems: "center", flexShrink: 0, border: "none", background: "transparent", color: "var(--label-secondary)", cursor: "pointer" }}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <input ref={linkRef} readOnly value={link} aria-label="Invite link" onFocus={(event) => event.target.select()} className="field" style={{ flex: "1 1 260px", width: "auto", minWidth: 0 }} />
        <button ref={copyRef} type="button" aria-describedby={noteId} onClick={copy} className="btn btn-primary pressable" style={{ minWidth: 116 }}>
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? "Copied" : "Copy link"}
        </button>
        <a href={mail} className="btn btn-secondary pressable"><Mail size={15} aria-hidden="true" /> Email it</a>
      </div>
      <span role="status" className="sr-only">{copied ? "Link copied" : ""}</span>
    </section>
  );
}
