import type { MarketEstimate } from "@/lib/valuation";
import { formatCurrency } from "@/lib/vehicleAnalytics";

/** Within this much of the middle, a price is just normal. */
const ABOUT_RIGHT = 0.03;
/** The strip runs from this far under the middle to this far over it. */
const REACH = 0.25;

/**
 * Where the asking price falls against similar cars. The shaded part is the
 * middle half of them, and the mark in it is their midpoint.
 */
export default function AskingPosition({ asking, market }: { asking: number; market: MarketEstimate }) {
  const { low, mid, high, count, source } = market;
  const gap = asking / mid - 1;
  const percent = `${Math.round(Math.abs(gap) * 100)}%`;
  const [label, color] =
    gap < -ABOUT_RIGHT ? [`${percent} below similar cars`, "var(--green)"] : gap > ABOUT_RIGHT ? [`${percent} above similar cars`, "var(--orange)"] : ["In line with similar cars", "var(--label-secondary)"];
  const at = (price: number) => Math.max(2, Math.min(98, 50 + ((price / mid - 1) / REACH) * 50));

  return (
    <div>
      <p style={{ fontSize: 11, fontWeight: 600, color: "var(--label)" }}>
        Asking is <span style={{ color }}>{label[0].toLowerCase() + label.slice(1)}</span>
      </p>
      <div
        role="img"
        aria-label={`Asking ${formatCurrency(asking)}. The middle half of ${count} ${source} runs from ${formatCurrency(low)} to ${formatCurrency(high)}.`}
        style={{ position: "relative", height: 34, margin: "6px 0 4px" }}
      >
        <span style={{ position: "absolute", insetInline: 0, top: 15, height: 4, borderRadius: 999, background: "rgba(var(--ink-rgb), 0.1)" }} />
        <span style={{ position: "absolute", left: `${at(low)}%`, width: `${at(high) - at(low)}%`, top: 12, height: 10, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.4)" }} />
        <span style={{ position: "absolute", left: "50%", top: 8, width: 2, height: 18, marginLeft: -1, borderRadius: 999, background: "var(--tint-text)" }} />
        <span style={{ position: "absolute", left: `${at(asking)}%`, top: 10, width: 14, height: 14, marginLeft: -7, borderRadius: 999, background: color, boxShadow: "0 0 0 3px var(--bg-card)" }} />
      </div>
      <p style={{ fontSize: 11, color: "var(--label-secondary)" }}>
        {count} {source}
      </p>
    </div>
  );
}
