"use client";

import { useEffect, useId, useState } from "react";
import axios from "axios";
import { Search } from "lucide-react";
import { roundEstimate } from "@/lib/opportunity";
import type { Comparable, MarketEstimate } from "@/lib/valuation";
import { formatCurrency, formatMiles, type LeadRecord } from "@/lib/vehicleAnalytics";

interface Lookup {
  estimate: MarketEstimate | null;
  comparables: Comparable[];
  provider: string;
}

const lookUp = (leadId: string) => axios.get<Lookup>("/api/leads/comparables", { params: { leadId } }).then((response) => response.data);

/**
 * This car against similar ones. Sample cars show theirs straight away; for a
 * real car it waits for a click, because each lookup is metered.
 */
export function SimilarCars({ lead, sample, onEstimate }: { lead: LeadRecord; sample: boolean; onEstimate?: (estimate: MarketEstimate) => void }) {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "failed">(sample ? "loading" : "idle");
  const [error, setError] = useState("");

  const found = (data: Lookup) => {
    setLookup(data);
    setStatus("idle");
    if (data.estimate) onEstimate?.(data.estimate);
  };
  const failed = (failure: unknown) => {
    setError((axios.isAxiosError(failure) && failure.response?.data?.error) || "Couldn't look up similar cars. Please try again.");
    setStatus("failed");
  };

  useEffect(() => {
    if (!sample) return;
    let current = true;
    lookUp(lead.id).then((data) => { if (current) { setLookup(data); setStatus("idle"); } }, (failure) => { if (current) failed(failure); });
    return () => {
      current = false;
    };
  }, [sample, lead.id]);

  if (status === "loading") return <div className="skeleton" style={{ height: 230 }} aria-label="Looking up similar cars" />;

  if (!lookup) {
    return (
      <>
        <p style={{ fontSize: 13, color: "var(--label-body)", marginBottom: 12 }}>
          Compare this car with ones like it that left dealers&apos; lots in the last 90 days. Uses one of your monthly Marketcheck lookups, and nothing is saved.
        </p>
        {status === "failed" && (
          <p role="alert" style={{ fontSize: 13, color: "var(--red)", marginBottom: 12 }}>
            {error}
          </p>
        )}
        <button
          type="button"
          className="btn btn-sm btn-secondary pressable"
          onClick={() => {
            setStatus("loading");
            lookUp(lead.id).then(found, failed);
          }}
        >
          <Search size={14} aria-hidden="true" /> Find similar cars
        </button>
      </>
    );
  }

  if (!lookup.estimate || !lead.miles || !lead.price) {
    return <p style={{ fontSize: 13, color: "var(--label-body)" }}>Not enough similar cars to price this one against, so the estimate above still comes from the asking price.</p>;
  }

  const { estimate, comparables, provider } = lookup;
  return (
    <>
      <p style={{ fontSize: 13, lineHeight: 1.5, color: "var(--label-body)" }}>
        {estimate.count} {estimate.source}, moved to this car&apos;s year and mileage, list for{" "}
        <strong className="tabular" style={{ color: "var(--label)" }}>
          {formatCurrency(roundEstimate(estimate.low))} to {formatCurrency(roundEstimate(estimate.high))}
        </strong>
        .
      </p>
      <PriceByMileage car={{ miles: lead.miles, price: lead.price }} estimate={estimate} comparables={comparables} />
      <p style={{ fontSize: 12, color: "var(--label-secondary)", marginTop: 10 }}>
        {provider === "Sample data" ? "Simulated listings, not real cars." : `Last listed prices from ${provider}, not sale prices.`}
      </p>
    </>
  );
}

/** Round numbers that cover a range in about `count` steps. */
function ticks(min: number, max: number, count: number): number[] {
  const rough = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((size) => size * power).find((size) => size >= rough) ?? 10 * power;
  const first = Math.ceil(min / step) * step;
  return Array.from({ length: Math.floor((max - first) / step) + 1 }, (_, index) => first + index * step);
}

const shortPrice = (value: number) => `$${(value / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
const shortMiles = (value: number) => (value === 0 ? "0" : `${(value / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k mi`);

/** Listed price against mileage: similar cars in gray, this one in color, and its estimated range where it belongs. */
function PriceByMileage({ car, estimate, comparables }: { car: { miles: number; price: number }; estimate: MarketEstimate; comparables: Comparable[] }) {
  const [near, setNear] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const tableId = useId();

  const prices = [...comparables.map(({ price }) => price), car.price, estimate.low, estimate.high];
  const allMiles = [...comparables.map(({ miles }) => miles), car.miles];
  const pad = (Math.max(...prices) - Math.min(...prices)) * 0.08;
  const yRange = [Math.min(...prices) - pad, Math.max(...prices) + pad];
  const xRange = [Math.max(0, Math.min(...allMiles) * 0.7), Math.max(...allMiles) * 1.06];
  const x = (miles: number) => ((miles - xRange[0]) / (xRange[1] - xRange[0])) * 100;
  const y = (price: number) => ((price - yRange[0]) / (yRange[1] - yRange[0])) * 100;
  const dot = (miles: number, price: number, size: number): React.CSSProperties => ({
    position: "absolute",
    left: `${x(miles)}%`,
    bottom: `${y(price)}%`,
    width: size,
    height: size,
    borderRadius: 999,
    transform: "translate(-50%, 50%)",
  });

  // The pointer picks the closest dot, so nobody has to land on a 9px target.
  const pick = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const [px, py] = [event.clientX - box.left, box.bottom - event.clientY];
    const distances = comparables.map((comp) => Math.hypot((x(comp.miles) / 100) * box.width - px, (y(comp.price) / 100) * box.height - py));
    const closest = distances.indexOf(Math.min(...distances));
    setNear(distances[closest] < 28 ? closest : null);
  };
  const shown = near === null ? null : comparables[near];

  return (
    <figure style={{ margin: "14px 0 0" }}>
      <figcaption style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 16px", marginBottom: 10, fontSize: 12, color: "var(--label-secondary)" }}>
        <Key swatch={<span style={{ width: 9, height: 9, borderRadius: 999, background: "var(--tint)" }} />}>This car&apos;s asking price</Key>
        <Key swatch={<span style={{ width: 4, height: 14, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.45)" }} />}>Estimated range</Key>
        <Key swatch={<span style={{ width: 8, height: 8, borderRadius: 999, background: "var(--chart-context)" }} />}>Similar cars</Key>
        <button type="button" className="btn btn-sm btn-plain pressable" style={{ marginLeft: "auto" }} aria-expanded={asTable} aria-controls={tableId} onClick={() => setAsTable((open) => !open)}>
          {asTable ? "Hide table" : "Show as table"}
        </button>
      </figcaption>

      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 8 }}>
        <div aria-hidden="true" className="tabular" style={{ position: "relative", width: 44, fontSize: 11, color: "var(--label-secondary)" }}>
          {ticks(yRange[0], yRange[1], 4).map((price) => (
            <span key={price} style={{ position: "absolute", right: 0, bottom: `${y(price)}%`, transform: "translateY(50%)" }}>
              {shortPrice(price)}
            </span>
          ))}
        </div>
        <div
          role="img"
          aria-label={`This car asks ${formatCurrency(car.price)} at ${formatMiles(car.miles)}. Similar cars suggest ${formatCurrency(roundEstimate(estimate.low))} to ${formatCurrency(roundEstimate(estimate.high))}.`}
          onPointerMove={pick}
          onPointerLeave={() => setNear(null)}
          style={{ position: "relative", height: 210, borderBottom: "1px solid var(--separator-strong)", touchAction: "pan-y" }}
        >
          {ticks(yRange[0], yRange[1], 4).map((price) => (
            <span key={price} style={{ position: "absolute", insetInline: 0, bottom: `${y(price)}%`, borderTop: "1px solid var(--separator)" }} />
          ))}
          {comparables.map((comp, index) => (
            <span key={index} style={{ ...dot(comp.miles, comp.price, index === near ? 12 : 9), background: index === near ? "var(--label)" : "var(--chart-context)", boxShadow: "0 0 0 2px var(--bg-card)" }} />
          ))}
          <span
            style={{
              position: "absolute",
              left: `${x(car.miles)}%`,
              bottom: `${y(estimate.low)}%`,
              height: `${y(estimate.high) - y(estimate.low)}%`,
              width: 8,
              borderRadius: 999,
              transform: "translateX(-50%)",
              background: "rgba(var(--tint-rgb), 0.45)",
              boxShadow: "0 0 0 2px var(--bg-card)",
            }}
          />
          <span style={{ ...dot(car.miles, car.price, 13), background: "var(--tint)", boxShadow: "0 0 0 2.5px var(--bg-card), 0 0 0 4px var(--tint)" }} />
          {shown && (
            <span
              className="tabular"
              style={{
                position: "absolute",
                left: `clamp(0px, calc(${x(shown.miles)}% - 75px), calc(100% - 150px))`,
                ...(y(shown.price) > 60 ? { top: `calc(${100 - y(shown.price)}% + 14px)` } : { bottom: `calc(${y(shown.price)}% + 14px)` }),
                width: 150,
                padding: "8px 11px",
                borderRadius: "var(--radius-sm)",
                fontSize: 12,
                color: "var(--label-secondary)",
                background: "var(--bg-elevated)",
                boxShadow: "0 0 0 1px var(--separator-strong), var(--shadow-md)",
                pointerEvents: "none",
              }}
            >
              <strong style={{ display: "block", fontSize: 14, color: "var(--label)" }}>{formatCurrency(shown.price)}</strong>
              {shown.year} · {formatMiles(shown.miles)}
            </span>
          )}
        </div>
        <span />
        <div aria-hidden="true" className="tabular" style={{ position: "relative", height: 20, marginTop: 6, fontSize: 11, color: "var(--label-secondary)" }}>
          {ticks(xRange[0], xRange[1], 4).map((miles) => (
            <span key={miles} style={{ position: "absolute", left: `${x(miles)}%`, transform: `translateX(-${x(miles)}%)`, whiteSpace: "nowrap" }}>
              {shortMiles(miles)}
            </span>
          ))}
        </div>
      </div>

      <div id={tableId} hidden={!asTable} style={{ maxHeight: 220, overflowY: "auto", marginTop: 12 }}>
        <table className="tabular" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, color: "var(--label-body)" }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--label-secondary)" }}>
              {["Year", "Mileage", "Listed for"].map((heading) => (
                <th key={heading} scope="col" style={{ padding: "6px 8px 6px 0", fontWeight: 600, borderBottom: "1px solid var(--separator)" }}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...comparables].sort((a, b) => a.price - b.price).map((comp, index) => (
              <tr key={index}>
                {[comp.year, formatMiles(comp.miles), formatCurrency(comp.price)].map((cell, column) => (
                  <td key={column} style={{ padding: "6px 8px 6px 0", borderBottom: "1px solid var(--separator)" }}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function Key({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
      <span aria-hidden="true" style={{ display: "inline-flex" }}>{swatch}</span>
      {children}
    </span>
  );
}
