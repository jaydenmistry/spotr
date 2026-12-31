"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronsUpDown, RotateCcw } from "lucide-react";
import { CarPhoto } from "@/components/marketing/CarPhoto";
import { ScoreRing } from "@/components/ui/ScoreRing";
import { useEarlyInput } from "@/components/ui/useEarlyInput";
import { useFlip } from "@/components/ui/useFlip";
import type { BuyBoxPriority } from "@/lib/buyBox";
import type { Recommendation } from "@/lib/opportunity";
import { DEMO_BUY_BOX } from "@/lib/demoCars";
import { rankSamples, type RankedSample } from "@/lib/sampleListings";
import { RECOMMENDATION_COLORS, tone } from "@/lib/ui/colors";
import { formatCurrency, formatMiles } from "@/lib/vehicleAnalytics";
import "./preview.css";

const START_GROSS = DEMO_BUY_BOX.targetMinGross;
const START_MILES = DEMO_BUY_BOX.maxMileage ?? 50000;
/** The demo's buy box covers more makes than the five cars shown here. */
const SHOWN_MAKES = new Set(rankSamples().map(({ lead }) => lead.make));
const START_PRIORITIES = Object.fromEntries(DEMO_BUY_BOX.makeRules.filter(({ make }) => SHOWN_MAKES.has(make)).map((rule) => [rule.make, rule.priority]));

/** The floating nav plus a little air. */
const NAV_HEIGHT = 84;

const NEXT_PRIORITY: Record<BuyBoxPriority, BuyBoxPriority> = { Core: "Opportunistic", Opportunistic: "Avoid", Avoid: "Core" };
const PRIORITY_COLORS: Record<BuyBoxPriority, string> = { Core: "var(--green)", Opportunistic: "var(--blue)", Avoid: "var(--red)" };

/**
 * A small working copy of the Opportunity Feed. Every change to the buy box
 * re-scores the sample cars in the browser with the same function the app's
 * feed API uses; nothing here is precomputed.
 */
export function FeedPreview() {
  const [targetGross, setTargetGross] = useState(START_GROSS);
  const [maxMileage, setMaxMileage] = useState(START_MILES);
  const [priorities, setPriorities] = useState<Record<string, BuyBoxPriority>>(START_PRIORITIES);
  // Null follows whichever car ranks first, until the visitor picks one.
  const [pickedId, setPickedId] = useState<string | null>(null);

  const ranked = useMemo(
    () =>
      rankSamples({
        ...DEMO_BUY_BOX,
        targetMinGross: targetGross,
        maxMileage,
        makeRules: Object.entries(priorities).map(([make, priority]) => ({ make, priority })),
      }),
    [targetGross, maxMileage, priorities]
  );
  const selected = ranked.find(({ lead }) => lead.id === pickedId) ?? ranked[0];
  const listRef = useFlip<HTMLOListElement>(ranked.map(({ lead }) => lead.id).join() + selected.lead.id);
  const controlsRef = useRef<HTMLFieldSetElement>(null);
  const changed =
    targetGross !== START_GROSS ||
    maxMileage !== START_MILES ||
    Object.entries(priorities).some(([make, priority]) => priority !== START_PRIORITIES[make]);

  // On small screens the breakdown opens under its row, so picking a car closes
  // the one above it and can carry the new row off the top. Bring it back.
  useEffect(() => {
    if (!pickedId || !window.matchMedia?.("(max-width: 900px)").matches) return;
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-flip="${pickedId}"]`);
    if (!list || !row) return;
    const hiddenBy = NAV_HEIGHT - (list.getBoundingClientRect().top + row.offsetTop - list.offsetTop);
    if (hiddenBy > 0) window.scrollBy({ top: -hiddenBy });
  }, [pickedId, listRef]);

  const reset = () => {
    setTargetGross(START_GROSS);
    setMaxMileage(START_MILES);
    setPriorities(START_PRIORITIES);
    setPickedId(null);
    // The button is about to disappear; don't take the keyboard's place with it.
    controlsRef.current?.querySelector("input")?.focus();
  };

  return (
    <section id="preview" className="preview" aria-labelledby="preview-title">
      <div className="preview-window">
        <header className="preview-bar">
          <h2 id="preview-title" className="t-headline">Opportunity Feed</h2>
          <span className="preview-sample">Sample data</span>
          {changed && (
            <button type="button" className="btn btn-sm btn-plain pressable" onClick={reset}>
              <RotateCcw size={13} aria-hidden="true" /> Reset
            </button>
          )}
        </header>

        <div className="preview-body">
          <div className="preview-main">
            <fieldset ref={controlsRef} className="preview-controls">
              <legend className="t-eyebrow">Your buy box</legend>
              <Slider label="Target gross" value={targetGross} display={formatCurrency(targetGross)} min={1000} max={15000} step={500} onChange={setTargetGross} />
              <Slider label="Max mileage" value={maxMileage} display={formatMiles(maxMileage)} min={10000} max={60000} step={1000} onChange={setMaxMileage} />
              <div className="preview-makes">
                {Object.entries(priorities).map(([make, priority]) => (
                  <button
                    key={make}
                    type="button"
                    className="preview-make pressable"
                    aria-label={`${make}: ${priority}. Change priority`}
                    onClick={() => setPriorities((current) => ({ ...current, [make]: NEXT_PRIORITY[current[make]] }))}
                    style={{ color: PRIORITY_COLORS[priority], background: tone(PRIORITY_COLORS[priority], 8) }}
                  >
                    {make} <span>{priority}</span>
                    <ChevronsUpDown size={11} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </fieldset>

            <ol ref={listRef} className="preview-list" aria-label="Sample cars, best score first">
              {ranked.map((item) => {
                const active = item.lead.id === selected.lead.id;
                return (
                  <li key={item.lead.id} data-flip={item.lead.id}>
                    <button type="button" className="preview-row" aria-current={active} onClick={() => setPickedId(item.lead.id)}>
                      <span className="preview-thumb">
                        <CarPhoto photo={item.photo} sizes="96px" alt="" />
                      </span>
                      <span className="preview-row-text">
                        <span className="preview-row-title">{item.lead.listingTitle}</span>
                        <span className="preview-row-meta tabular">
                          <span>Asking {formatCurrency(item.lead.price)}</span>
                          <span>{formatMiles(item.lead.miles)}</span>
                        </span>
                      </span>
                      <RecommendationPill recommendation={item.assessment.recommendation} />
                      <ScoreRing score={item.assessment.finalOpportunityScore} size={42} />
                    </button>
                    {active && (
                      <div className="show-compact preview-inline">
                        <Breakdown item={item} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          <section className="preview-detail hide-compact" aria-label="Score breakdown">
            <div className="preview-photo">
              <div key={selected.photo.name} className="preview-photo-frame">
                <CarPhoto photo={selected.photo} sizes="(max-width: 900px) 100vw, 540px" />
              </div>
              <div className="preview-photo-caption" data-theme="dark">
                <RecommendationPill recommendation={selected.assessment.recommendation} />
                <p className="t-title3">{selected.lead.listingTitle}</p>
              </div>
            </div>
            <Breakdown item={selected} />
          </section>
        </div>
      </div>

      <p className="preview-note">
        This runs the same scoring code as the app. The cars and the similar ones they&apos;re priced against are made up, and scores, ranges, and max
        offers are Spotr estimates, not appraisals. <Link href="/demo" prefetch={false}>Open the full demo</Link>
      </p>
      <p className="sr-only" aria-live="polite">
        {`Top car: ${ranked[0].lead.listingTitle}, ${ranked[0].assessment.recommendation}, score ${ranked[0].assessment.finalOpportunityScore}.`}
      </p>
    </section>
  );
}

function Slider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const ref = useEarlyInput<HTMLDivElement>((field) => onChange(Number(field.value)));
  return (
    <div ref={ref} className="preview-slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id} className="tabular">{display}</output>
      <input
        id={id}
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={display}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ ["--filled" as string]: `${((value - min) / (max - min)) * 100}%` }}
      />
    </div>
  );
}

function RecommendationPill({ recommendation }: { recommendation: Recommendation }) {
  const color = RECOMMENDATION_COLORS[recommendation];
  return (
    <span className="preview-pill" style={{ color, background: tone(color, 8) }}>
      {recommendation}
    </span>
  );
}

/** The math behind one score: the money, then points per factor, then deductions. */
function Breakdown({ item: { lead, assessment } }: { item: RankedSample }) {
  const { estimatedRange, maxOffer } = assessment;
  return (
    <div className="breakdown">
      <dl className="breakdown-prices">
        <div>
          <dt>Asking price</dt>
          <dd className="tabular">{formatCurrency(lead.price)}</dd>
        </div>
        <div>
          <dt>Est. retail range</dt>
          <dd className="tabular">{estimatedRange ? `${formatCurrency(estimatedRange.low)} – ${formatCurrency(estimatedRange.high)}` : "Unavailable"}</dd>
        </div>
        <div>
          <dt>Max offer (est.)</dt>
          <dd className="tabular" style={{ color: "var(--tint-text)" }}>
            {formatCurrency(maxOffer.amount)}
          </dd>
        </div>
      </dl>
      <p className="breakdown-reason">
        {assessment.recommendationReason}
        {lead.market && <span> Range from {lead.market.count} {lead.market.source}.</span>}
      </p>
      <ul className="breakdown-bands">
        {assessment.bands.map((band) => (
          <li key={band.key}>
            <span>{band.label}</span>
            <span className="breakdown-track" aria-hidden="true">
              <span style={{ transform: `scaleX(${band.points / band.max})` }} />
            </span>
            <span className="tabular">
              {band.points}/{band.max}
            </span>
          </li>
        ))}
      </ul>
      <p className="breakdown-total tabular">
        {assessment.riskPenalty > 0
          ? `${assessment.rawScoreBeforeRisk} points − ${assessment.riskPenalty} for risk = ${assessment.finalOpportunityScore} of 100`
          : `${assessment.finalOpportunityScore} of 100, with no risk deductions`}
      </p>
    </div>
  );
}
