"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { readSession } from "@/components/auth/SessionProvider";
import { demoErrorMessage } from "@/lib/login";

const DEMO_HOME = "/dashboard/feed";

/** Gives the visitor a workspace and takes them to it. Someone already signed in just goes to their own dashboard. */
export function StartDemo() {
  const [error, setError] = useState("");
  // Effects can run twice in development; one visit should make one workspace.
  const started = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const start = useCallback(async () => {
    const enter = async () => {
      if (await readSession()) return;
      const result = await signIn("demo", { redirect: false });
      if (!result?.ok) throw new Error(result?.error ?? "");
    };
    // A full page load, so the dashboard starts with the new session.
    await enter().then(
      () => window.location.replace(DEMO_HOME),
      (failure) => setError(demoErrorMessage(failure instanceof Error ? failure.message : ""))
    );
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  // The two states swap places, so hand the keyboard to whichever is showing.
  useEffect(() => {
    if (error) headingRef.current?.focus();
  }, [error]);

  if (error) {
    return (
      <>
        <h1 ref={headingRef} tabIndex={-1} className="t-title2" style={{ marginTop: 28, color: "var(--label)", outline: "none" }}>The demo didn&apos;t start.</h1>
        <p role="alert" style={{ margin: "10px 0 24px", color: "var(--label-secondary)" }}>{error}</p>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary pressable"
            onClick={() => {
              setError("");
              void start();
            }}
          >
            Try again
          </button>
          <Link href="/" className="btn btn-secondary pressable">Back to home</Link>
        </div>
      </>
    );
  }

  return (
    <div role="status">
      <h1 className="t-title2" style={{ marginTop: 28, color: "var(--label)" }}>Setting up your demo…</h1>
      <p style={{ marginTop: 10, color: "var(--label-secondary)" }}>A private workspace with sample cars. Change anything you like.</p>
      <noscript>
        <p style={{ marginTop: 16, color: "var(--label)" }}>The demo needs JavaScript turned on.</p>
      </noscript>
    </div>
  );
}
