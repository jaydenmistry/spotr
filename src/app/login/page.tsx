"use client";

import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { AuthCard, AuthField, AuthHeading, SubmitButton } from "@/components/auth/AuthCard";
import { FormError } from "@/components/ui/FormError";
import { afterLogin, loginErrorMessage } from "@/lib/login";
import Link from "next/link";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <AuthField label="Email" icon={Mail} type="email" autoComplete="email" required {...invalid} value={email} onChange={(e) => setEmail(e.target.value)} />
        <AuthField label="Password" icon={Lock} type="password" autoComplete="current-password" required {...invalid} value={password} onChange={(e) => setPassword(e.target.value)} />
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
