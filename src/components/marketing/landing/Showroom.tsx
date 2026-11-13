import { Check, X } from "lucide-react";
import { photoSrcSet } from "@/lib/photos";

const COLUMNS = 5;
const ROWS = 4;
const WIDE = [1600, 2400, 3200];
const NARROW = [800, 1280];

/**
 * Bays the scan stops at, keyed "column-row". Illustrative only: the reasons
 * are the checks a buy box really makes, not claims about these cars.
 */
const SCAN: Record<string, { stop: number; verdict: string; match?: boolean }> = {
  "4-1": { stop: 0, verdict: "Over your mileage cap" },
  "5-3": { stop: 1, verdict: "Above your price band" },
  "4-3": { stop: 2, verdict: "Outside your radius" },
  "5-2": { stop: 3, verdict: "Fits your buy box", match: true },
};

/**
 * A glass showroom at night. The photo is fully lit; each bay is covered by a
 * dark pane, and "turning on the light" just fades that pane. So the scan and
 * the lights that follow the cursor are plain CSS (hero.css), with no script.
 */
export function Showroom() {
  return (
    <div className="showroom" aria-hidden="true">
      <div className="showroom-stage">
        <picture>
          <source media="(max-width: 760px)" type="image/avif" srcSet={photoSrcSet("showroom-narrow", NARROW, "avif")} sizes="100vw" />
          <source media="(max-width: 760px)" type="image/webp" srcSet={photoSrcSet("showroom-narrow", NARROW, "webp")} sizes="100vw" />
          <source type="image/avif" srcSet={photoSrcSet("showroom", WIDE, "avif")} sizes="max(100vw, 235vh)" />
          {/* eslint-disable-next-line @next/next/no-img-element -- prebuilt sizes; see CarPhoto */}
          <img className="showroom-photo" src="/photos/showroom-1600.webp" srcSet={photoSrcSet("showroom", WIDE, "webp")} sizes="max(100vw, 235vh)" alt="" fetchPriority="high" />
        </picture>
        <div className="showroom-bays">
          {Array.from({ length: ROWS * COLUMNS }, (_, index) => {
            const column = (index % COLUMNS) + 1;
            const scan = SCAN[`${column}-${Math.floor(index / COLUMNS) + 1}`];
            return (
              <span
                key={index}
                className="bay"
                data-column={column}
                data-scan={scan ? (scan.match ? "match" : "miss") : undefined}
                style={scan && { ["--stop" as string]: scan.stop }}
              >
                {scan && (
                  <>
                    <span className="bay-brackets" />
                    <span className="bay-verdict">
                      {scan.match ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}
                      {scan.verdict}
                    </span>
                  </>
                )}
              </span>
            );
          })}
        </div>
      </div>
      <div className="showroom-scrim" />
    </div>
  );
}
