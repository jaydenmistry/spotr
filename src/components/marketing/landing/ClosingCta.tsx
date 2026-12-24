import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CarPhoto } from "@/components/marketing/CarPhoto";
import { CAR_PHOTOS } from "@/lib/photos";

export function ClosingCta() {
  return (
    <section className="lp-section closing-section" style={{ paddingBottom: 110 }}>
      <div className="closing" data-theme="dark">
        <div className="closing-photo">
          <CarPhoto photo={CAR_PHOTOS.ferrari} sizes="(max-width: 900px) 100vw, 860px" alt="" />
        </div>
        <div className="closing-copy">
          <h2 className="lp-h2">Your next great buy may already be listed.</h2>
          <p>Look around with sample cars, or tell us about your buying desk and we&apos;ll set up a workspace for your team.</p>
          <div className="closing-actions">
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
