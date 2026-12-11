"use client";

import { motion } from "motion/react";
import { spring } from "@/lib/motion";
import type { OpportunityAssessment } from "@/lib/opportunity";

/** The five factors behind a score, the points each one earned, and what risk took off. */
export function ScoreBreakdown({
  assessment,
  listRisks = true,
}: {
  assessment: Pick<OpportunityAssessment, "bands" | "riskFactors" | "riskPenalty" | "rawScoreBeforeRisk" | "finalOpportunityScore">;
  /** Off where the risks already have their own list. */
  listRisks?: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      <p style={{ fontSize: 12, color: "var(--label-secondary)" }}>Deterministic heuristic — not an AI model or market appraisal.</p>
      {assessment.bands.map((band, index) => {
        const strong = band.points >= band.max * 0.6;
        return (
          <div key={band.key}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12 }}>
              <span style={{ color: "var(--label-secondary)" }}>
                <span style={{ fontWeight: 600, color: "var(--label)" }}>{band.label}.</span> {band.detail}
              </span>
              <span className="tabular" style={{ fontWeight: 600, flexShrink: 0, color: strong ? "var(--green)" : "var(--label-secondary)" }}>
                {band.points}/{band.max}
              </span>
            </div>
            <div aria-hidden="true" style={{ height: 3, borderRadius: 999, background: "rgba(var(--ink-rgb), 0.08)", marginTop: 5, overflow: "hidden" }}>
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: band.max > 0 ? band.points / band.max : 0 }}
                transition={{ ...spring.smooth, delay: 0.05 + index * 0.04 }}
                style={{ height: "100%", borderRadius: 999, transformOrigin: "left", background: strong ? "var(--green)" : "var(--label-tertiary)" }}
              />
            </div>
          </div>
        );
      })}
      {listRisks &&
        assessment.riskFactors.map((risk) => (
          <div key={risk.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12 }}>
            <span style={{ color: "var(--label-secondary)" }}>
              <span style={{ fontWeight: 600, color: "var(--red)" }}>Risk — {risk.label}.</span> {risk.detail}
            </span>
            <span className="tabular" style={{ fontWeight: 600, flexShrink: 0, color: "var(--red)" }}>−{risk.points}</span>
          </div>
        ))}
      <p className="tabular" style={{ fontSize: 12, fontWeight: 600, color: "var(--label)", borderTop: "1px solid var(--separator)", paddingTop: 8 }}>
        Raw {assessment.rawScoreBeforeRisk} − risk {assessment.riskPenalty} = {assessment.finalOpportunityScore} / 100
      </p>
    </div>
  );
}
