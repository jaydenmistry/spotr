"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import axios from "axios";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { signIn, useSession } from "next-auth/react";
import { AuthCard, AuthField, AuthHeading, SubmitButton } from "@/components/auth/AuthCard";
import { FormError } from "@/components/ui/FormError";
import { newPasswordError, tokenFromHash, type InviteDetails } from "@/lib/invite";
import { ROLE_INFO } from "@/lib/roles";

const JOINED_HOME = "/dashboard/feed";

// Opening a second link in the same tab only changes the part after the #,
// which doesn't reload the page.
function onHashChange(changed: () => void) {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

/** Where an invite link lands. The token is in the URL's hash, so only the browser can read it (src/lib/invite.ts). */
export default function InvitePage() {
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash, () => null);
  return <AuthCard>{hash === null ? <Checking /> : <Invite key={hash} token={tokenFromHash(hash)} />}</AuthCard>;
}

function Checking() {
  return (
    <div role="status" style={{ minHeight: 372 }}>
      <span className="sr-only">Checking your invite</span>
      <div className="skeleton" style={{ width: 210, height: 30, margin: "2px auto 12px" }} />
      <div className="skeleton" style={{ width: 260, height: 16, margin: "0 auto 52px" }} />
      {[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 44, marginBottom: 38 }} />)}
    </div>
  );
}

interface Problem {
  title: string;
  message: string;
  next: "retry" | "sign-in" | "ask";
}

const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";
const INCOMPLETE: Problem = { title: "That link is incomplete", message: "Part of it is missing. Copy the whole link and open it again.", next: "ask" };

/** What the server said, sorted by what the visitor can do about it. */
function problemFrom(error: unknown): Problem {
  const response = axios.isAxiosError(error) ? error.response : undefined;
  const message = (response?.data as { error?: string } | undefined)?.error ?? UNREACHABLE;
  if (response?.status === 404) return { title: "Ask for a new link", message, next: "ask" };
  if (response?.status === 409) return { title: "You already have an account", message, next: "sign-in" };
  return { title: "Couldn't open your invite", message, next: "retry" };
}

function Invite({ token }: { token: string }) {
  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [problem, setProblem] = useState<Problem | null>(token ? null : INCOMPLETE);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let active = true;
    axios.post<InviteDetails>("/api/invites/open", { token }).then(
      ({ data }) => active && setInvite(data),
      (error) => active && setProblem(problemFrom(error))
    );
    return () => {
      active = false;
    };
  }, [token, attempt]);

  const retry = () => {
    setProblem(null);
    setAttempt((count) => count + 1);
  };

  if (problem) return <ProblemNote {...problem} onRetry={retry} />;
  return invite ? <JoinForm token={token} invite={invite} onProblem={setProblem} afterRetry={attempt > 0} /> : <Checking />;
}

function ProblemNote({ title, message, next, onRetry }: Problem & { onRetry: () => void }) {
  const noteRef = useRef<HTMLDivElement>(null);
  // It replaces what the visitor was using, so the keyboard moves to it too.
  useEffect(() => noteRef.current?.focus(), []);
  return (
    <>
      <div ref={noteRef} role="alert" tabIndex={-1} style={{ outline: "none" }}>
        <AuthHeading title={title}>{message}</AuthHeading>
      </div>
      <div style={{ display: "flex", justifyContent: "center" }}>
        {next === "retry" ? (
          <button type="button" className="btn btn-primary pressable" onClick={onRetry}>Try again</button>
        ) : (
          <Link href="/login" className={`btn pressable ${next === "sign-in" ? "btn-primary" : "btn-secondary"}`}>
            {next === "sign-in" ? "Sign in" : "I already have an account"}
          </Link>
        )}
      </div>
    </>
  );
}

function JoinForm({ token, invite, onProblem, afterRetry }: { token: string; invite: InviteDetails; onProblem: (problem: Problem) => void; afterRetry: boolean }) {
  const viewer = useSession().data?.user;
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // "Try again" is gone once this shows up, so the keyboard needs somewhere to be.
  useEffect(() => {
    if (afterRetry) inputRef.current?.focus();
  }, [afterRetry]);

  const rejectPassword = (message: string) => {
    setPasswordError(message);
    inputRef.current?.focus();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setPasswordError(null);
    const problem = newPasswordError(password, invite.email);
    if (problem) return rejectPassword(problem);

    setBusy(true);
    try {
      await axios.post("/api/invites/accept", { token, password });
    } catch (failure) {
      setBusy(false);
      const problem = problemFrom(failure);
      // The link is no use anymore. Anything else can be fixed right here.
      if (problem.next !== "retry") return onProblem(problem);
      if (axios.isAxiosError(failure) && failure.response?.status === 400) return rejectPassword(problem.message);
      setError(problem.message);
      return inputRef.current?.focus();
    }
    // The account exists now, so anything that stops this sign-in is for the login page to explain.
    const result = await signIn("credentials", { email: invite.email, password, redirect: false }).catch(() => null);
    // A full page load, so the dashboard starts with the new session.
    window.location.assign(result?.ok ? JOINED_HOME : "/login");
  };

  return (
    <>
      <AuthHeading title="Join your team">
        <strong style={{ fontWeight: 600, color: "var(--label)", overflowWrap: "anywhere" }}>{invite.invitedBy}</strong> invited you to Spotr. Set a password to get in.
      </AuthHeading>

      <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Password managers save the new password under this. */}
        <AuthField label="Email" icon={Mail} type="email" autoComplete="username" readOnly value={invite.email} />
        <div>
          <AuthField
            ref={inputRef}
            label="New password"
            icon={Lock}
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-invalid={Boolean(passwordError)}
            aria-describedby="password-help"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setPasswordError(null);
            }}
            trailing={
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible((shown) => !shown)}
                className="btn btn-sm btn-plain pressable"
                style={{ position: "absolute", right: 7, bottom: 7 }}
              >
                {visible ? "Hide" : "Show"}
              </button>
            }
          />
          <p id="password-help" aria-live="polite" style={{ marginTop: 6, fontSize: 12, color: passwordError ? "var(--red)" : "var(--label-secondary)" }}>
            {passwordError ?? "At least 12 characters. A few unrelated words work well."}
          </p>
        </div>
        <FormError message={error} />
        <SubmitButton busy={busy} busyLabel="Joining…">
          Join <ArrowRight size={17} />
        </SubmitButton>
      </form>

      <p style={{ marginTop: 18, fontSize: 13, color: "var(--label-secondary)", textAlign: "center", textWrap: "balance", overflowWrap: "anywhere" }}>
        {viewer
          ? `You're signed in ${viewer.demo ? "to the demo" : `as ${viewer.email}`}. Joining signs you in as ${invite.email} instead.`
          : `You'll join as ${invite.role === "admin" ? "an admin" : "a member"}. ${ROLE_INFO[invite.role].about}`}
      </p>
    </>
  );
}
