import { scoreColor } from "@/lib/ui/colors";

/** A 0–100 score inside a ring. The ring and its color ease to a new score in CSS. */
export function ScoreRing({ score, size = 54 }: { score: number; size?: number }) {
  const clamped = Math.max(0, Math.min(score, 100));
  return (
    <span className="score-ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 50 50" aria-hidden="true">
        <circle cx="25" cy="25" r="21" stroke="rgba(var(--ink-rgb), 0.12)" />
        <circle className="score-ring-value" cx="25" cy="25" r="21" pathLength={100} strokeDasharray={100} style={{ strokeDashoffset: 100 - clamped, stroke: scoreColor(score) }} />
      </svg>
      <span className="tabular" style={{ fontSize: size * 0.32 }}>
        <span className="sr-only">Score </span>
        {score}
      </span>
    </span>
  );
}
