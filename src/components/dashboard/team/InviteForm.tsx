"use client";

import { useId, useRef, useState } from "react";
import { FormError } from "@/components/ui/FormError";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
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
  const emailRef = useRef<HTMLInputElement>(null);
  const errorId = useId();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const problem = await onCreate(email, role);
    setBusy(false);
    setError(problem);
    if (problem) emailRef.current?.focus();
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Invite someone" className="card" style={CARD}>
      <h2 className="t-headline" style={{ color: "var(--label)", marginBottom: 14 }}>Invite someone</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="t-footnote" style={{ fontWeight: 600, color: "var(--label-secondary)" }}>Work email</span>
          <input
            ref={emailRef}
            id={INVITE_EMAIL_ID}
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            className="field"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
          />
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
