"use client";

import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { AuthCard, AuthField, AuthHeading, SubmitButton } from "@/components/auth/AuthCard";
import { FormError } from "@/components/ui/FormError";
import { useEarlyInput } from "@/components/ui/useEarlyInput";
import { afterLogin, loginErrorMessage } from "@/lib/login";
import Link from "next/link";

const subscribeNoop = () => () => {};
/** Someone who just set a password with a one-time link, but couldn't be signed in with it right away. */
const justSaved = () => new URLSearchParams(window.location.search).has("saved");

export default function LoginPage() {
  const saved = useSyncExternalStore(subscribeNoop, justSaved, () => false);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const formRef = useEarlyInput<HTMLFormElement>(({ type, value }) => (type === "password" ? setPassword(value) : setEmail(value)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (res?.error) {
        setError(loginErrorMessage(res.error));
        setLoading(false);
      } else {
        router.push(afterLogin(new URLSearchParams(window.location.search).get("callbackUrl")));
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setLoading(false);
    }
  };

  const invalid = { "aria-invalid": Boolean(error), "aria-describedby": error ? "login-error" : undefined };
  return (
    <AuthCard shake={Boolean(error)}>
      <AuthHeading title="Sign in">Welcome back to your buying desk.</AuthHeading>

      {saved && (
        <p role="status" style={{ marginBottom: 16, padding: "10px 14px", borderRadius: "var(--radius-md)", background: "rgba(var(--tint-rgb), 0.12)", fontSize: 13, fontWeight: 500, color: "var(--tint-text)" }}>
          Your new password is saved. Sign in with it.
        </p>
      )}

      <form ref={formRef} method="dialog" onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <AuthField label="Email" icon={Mail} type="email" autoComplete="email" required {...invalid} value={email} onChange={(e) => setEmail(e.target.value)} />
        <div>
          <AuthField label="Password" icon={Lock} type="password" autoComplete="current-password" required {...invalid} value={password} onChange={(e) => setPassword(e.target.value)} />
          <p style={{ marginTop: 6, fontSize: 12, color: "var(--label-secondary)" }}>Forgot it? Ask an admin on your team for a reset link.</p>
        </div>
        <FormError id="login-error" message={error} />
        <SubmitButton busy={loading} busyLabel="Signing in…">
          Sign in <ArrowRight size={17} />
        </SubmitButton>
      </form>

      <p style={{ marginTop: 18, fontSize: 14, color: "var(--label-secondary)", textAlign: "center", textWrap: "balance" }}>
        New to Spotr?{" "}
        <Link href="/request-access" style={{ color: "var(--tint-text)", fontWeight: 600, textDecoration: "none" }}>
          Request access
        </Link>
        , or{" "}
        <Link href="/demo" prefetch={false} style={{ color: "var(--tint-text)", fontWeight: 600, textDecoration: "none" }}>
          try the demo
        </Link>
      </p>
    </AuthCard>
  );
}
