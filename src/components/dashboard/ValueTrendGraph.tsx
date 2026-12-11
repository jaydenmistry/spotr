import { formatSignedPercent } from "@/lib/vehicleAnalytics";

/** The heuristic never projects more than this in a year, so every card shares one scale. */
const MAX_CHANGE = 0.18;
const MIDDLE = 27;

/**
 * Spotr's 12-month projection. It's a straight line because the projection is
 * a single percentage; the dashed line is today's asking price, and a steeper
 * line always means a bigger change.
 */
export default function ValueTrendGraph({ changePercent }: { changePercent: number }) {
  // The same 1% band that getVehicleAnalytics() calls flat.
  const color = changePercent > 0.01 ? "var(--green)" : changePercent < -0.01 ? "var(--orange)" : "var(--label-secondary)";
  const end = MIDDLE - Math.max(-1, Math.min(changePercent / MAX_CHANGE, 1)) * 21;

  return (
    <svg
      viewBox="0 0 240 54"
      style={{ display: "block", width: "100%" }}
      role="img"
      aria-label={`Spotr 12-month projection (estimate): ${formatSignedPercent(changePercent)}`}
    >
      <line x1="6" y1={MIDDLE} x2="234" y2={MIDDLE} stroke="var(--separator-strong)" strokeWidth="1.5" strokeDasharray="4 5" />
      <path d={`M 6 ${MIDDLE} L 234 ${end} L 234 ${MIDDLE} Z`} fill={color} opacity="0.12" />
      <path d={`M 6 ${MIDDLE} L 234 ${end}`} pathLength={1} className="draw-line" fill="none" stroke={color} strokeLinecap="round" strokeWidth="3" />
      <circle cx="234" cy={end} r="3.5" fill="var(--bg-card)" stroke={color} strokeWidth="2" />
    </svg>
  );
}
