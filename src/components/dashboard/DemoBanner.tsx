import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Tops every page of a demo, so nobody takes its cars, prices or people for real ones. On the feed, where a demo opens, it says where to start. */
export function DemoBanner({ onFeed }: { onFeed: boolean }) {
  return (
    <section aria-label="About this demo" className="demo-banner">
      <p>
        <strong>Private demo.</strong> The cars, prices and people are made up.
        <span className="hide-compact">
          {onFeed ? " Open the top car to see why it ranks first." : " Only you can see your changes, and they last a day."}
        </span>
      </p>
      <Link href="/request-access">
        Request access <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </section>
  );
}
