import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Tops every page of a demo, so nobody takes the sample cars for real ones. */
export function DemoBanner() {
  return (
    <section aria-label="About this demo" className="demo-banner">
      <p>
        <strong>You&apos;re in a private demo.</strong> The cars and prices are made up.
        <span className="hide-compact"> Change anything: only you can see it, and it&apos;s deleted after a day.</span>
      </p>
      <Link href="/request-access">
        Request access <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </section>
  );
}
