import type { Metadata } from "next";
import { SpotrLogo } from "@/components/ui/SpotrLogo";
import { StartDemo } from "./StartDemo";

export const metadata: Metadata = {
  title: "Live demo",
  description: "Try Spotr with sample cars. No account needed.",
  robots: { index: false },
};

export default function DemoPage() {
  return (
    <main style={{ position: "relative", minHeight: "100svh", display: "grid", placeItems: "center", padding: 24, overflow: "hidden", background: "var(--bg-base)" }}>
      <div aria-hidden="true" className="lp-hero-glow" />
      <div style={{ position: "relative", maxWidth: 420, textAlign: "center" }}>
        <SpotrLogo size={44} />
        <StartDemo />
      </div>
    </main>
  );
}
