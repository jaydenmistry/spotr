import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Tops every page of a demo, so nobody takes the sample cars for real ones. */
export function DemoBanner() {
  return (
    <section aria-label="About this demo" className="demo-banner">
      <p>
        <strong>You&apos;re in a private demo</strong> with made-up cars and prices.
        <span className="hide-compact"> Open the top car to see why it ranks first. Only you can see your changes, and they&apos;re gone after a day.</span>
      </p>
      <Link href="/request-access">
        Request access <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </section>
  );
}
