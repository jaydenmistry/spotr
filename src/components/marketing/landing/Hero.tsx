import Link from "next/link";
import { ArrowRight, Radar } from "lucide-react";
import { Showroom } from "./Showroom";
import "./hero.css";

/** Always dark, in either theme: the photo is a night scene. */
export function Hero() {
  return (
    <section className="hero" data-theme="dark">
      <Showroom />
      <div className="hero-inner">
        <div className="hero-copy">
          <p className="hero-eyebrow">
            <Radar size={14} aria-hidden="true" /> Acquisition intelligence for dealers
          </p>
          <h1 className="lp-display">
            <span className="hero-line">Spot it first.</span>{" "}
            <span className="hero-line lp-gradient-text">Buy it right.</span>
          </h1>
          <p className="hero-lede">
            Spotr ranks vehicle listings against what your desk actually buys, shows the math behind every score, and tracks each deal
            until it&apos;s on your lot.
          </p>
          <div className="hero-actions">
            <Link href="/demo" prefetch={false} className="btn btn-lg btn-primary pressable">
              Try the demo <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link href="/request-access" className="btn btn-lg btn-secondary pressable">
              Request access
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
