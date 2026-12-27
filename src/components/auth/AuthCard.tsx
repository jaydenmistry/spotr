"use client";

import Link from "next/link";
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { SpotrLogo } from "@/components/ui/SpotrLogo";
import { spring } from "@/lib/motion";

/** The frame for signing in and for joining a team: one card, centered under the logo. */
export function AuthCard({ shake = false, children }: { shake?: boolean; children: React.ReactNode }) {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 16px",
        position: "relative",
        overflow: "hidden",
        background: "var(--bg-base)",
      }}
    >
      <div aria-hidden="true" className="lp-hero-glow" style={{ inset: "-30% -20% auto" }} />

      <div style={{ position: "absolute", top: "calc(16px + env(safe-area-inset-top))", right: 16, width: 64 }}>
        <ThemeToggle label={false} />
      </div>

      <div style={{ position: "relative", width: "100%", maxWidth: 400 }}>
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={spring.bouncy}
          style={{ display: "flex", justifyContent: "center", marginBottom: 28 }}
        >
          <Link href="/" aria-label="Spotr home" className="pressable" style={{ textDecoration: "none" }}>
            <SpotrLogo size={44} />
          </Link>
        </motion.div>

        <motion.div
          initial={{ y: 24, scale: 0.97 }}
          animate={shake ? { y: 0, scale: 1, x: [0, -10, 9, -6, 4, 0] } : { y: 0, scale: 1, x: 0 }}
          transition={shake ? { duration: 0.42, ease: "easeOut" } : { ...spring.smooth, delay: 0.08 }}
          className="material"
          style={{
            borderRadius: "var(--radius-xl)",
            border: "1px solid var(--separator)",
            boxShadow: "var(--shadow-lg), inset 0 1px 0 var(--material-edge)",
            padding: "32px 28px 28px",
          }}
        >
          {children}
        </motion.div>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          style={{ textAlign: "center", marginTop: 20 }}
        >
          <Link href="/" className="hover-label" style={{ fontSize: 13, color: "var(--label-secondary)", textDecoration: "none" }}>
            ← Back to spotrcars.com
          </Link>
        </motion.p>
      </div>
    </main>
  );
}

export function AuthHeading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="t-title1" style={{ color: "var(--label)", textAlign: "center" }}>{title}</h1>
      <p className="t-subhead" style={{ color: "var(--label-secondary)", textAlign: "center", marginTop: 6, marginBottom: 26, textWrap: "balance", overflowWrap: "anywhere" }}>{children}</p>
    </>
  );
}

/** A labeled input with an icon on the left and, for passwords, room for a button on the right. */
export function AuthField({
  label,
  icon: Icon,
  trailing,
  ...input
}: { label: string; icon: LucideIcon; trailing?: React.ReactNode } & React.ComponentPropsWithRef<"input">) {
  return (
    <div style={{ position: "relative" }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="t-footnote" style={{ fontWeight: 600, color: "var(--label-secondary)" }}>{label}</span>
        <span style={{ position: "relative" }}>
          <Icon aria-hidden="true" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", width: 16, height: 16, color: "var(--label-secondary)", pointerEvents: "none" }} />
          <input {...input} className="field" style={{ height: 44, paddingLeft: 38, fontSize: 15, ...(trailing ? { paddingRight: 68 } : {}) }} />
        </span>
      </label>
      {trailing}
    </div>
  );
}

export function SubmitButton({ busy, busyLabel, children }: { busy: boolean; busyLabel: string; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="btn btn-lg btn-primary pressable" style={{ width: "100%", marginTop: 6 }}>
      {busy ? (
        <>
          <span aria-hidden="true" style={{ width: 16, height: 16, borderRadius: 999, border: "2px solid rgba(255,255,255,0.35)", borderTopColor: "#fff", animation: "spin 0.8s linear infinite" }} />
          {busyLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
