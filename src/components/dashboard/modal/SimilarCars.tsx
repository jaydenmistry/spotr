"use client";

import { useEffect, useId, useRef, useState } from "react";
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

/** Fewer than this and the middle can still move around a lot. */
const SMALL_GROUP = 12;

/**
 * This car against similar ones. Sample cars show theirs straight away; for a
 * real car it waits for a click, because each lookup is metered.
 */
export function SimilarCars({ lead, sample, onEstimate }: { lead: LeadRecord; sample: boolean; onEstimate?: (estimate: MarketEstimate) => void }) {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [loading, setLoading] = useState(sample);
  const [error, setError] = useState("");
  const resultRef = useRef<HTMLParagraphElement>(null);

  const found = (data: Lookup) => {
    setLookup(data);
    setLoading(false);
    if (data.estimate) onEstimate?.(data.estimate);
  };
  const failed = (failure: unknown) => {
    setError((axios.isAxiosError(failure) && failure.response?.data?.error) || "Couldn't look up similar cars. Please try again.");
    setLoading(false);
  };

  useEffect(() => {
    if (!sample) return;
    let current = true;
    lookUp(lead.id).then(
      (data) => {
        if (!current) return;
        setLookup(data);
        setLoading(false);
      },
      (failure) => current && failed(failure)
    );
    return () => {
      current = false;
    };
  }, [sample, lead.id]);

  if (!lookup) {
    if (sample && loading) return <div className="skeleton" style={{ height: 270 }} aria-hidden="true" />;
    return (
      <>
        {!sample && (
          <p style={{ fontSize: 13, color: "var(--label-body)", marginBottom: 12 }}>
            Compare this car with ones like it that dealers stopped listing in the last 90 days. Each lookup is a metered Marketcheck call, so it only runs when
            you ask, and nothing is saved.
          </p>
        )}
        {error && (
          <p role="alert" style={{ fontSize: 13, color: "var(--red)", marginBottom: 12 }}>
            {error}
          </p>
        )}
        <button
          type="button"
          className="btn btn-sm btn-secondary pressable"
          aria-disabled={loading}
          onClick={() => {
            if (loading) return;
            setLoading(true);
            setError("");
            lookUp(lead.id).then(found, failed).then(() => resultRef.current?.focus());
          }}
        >
          <Search size={14} aria-hidden="true" /> {loading ? "Looking…" : error ? "Try again" : "Find similar cars"}
        </button>
      </>
    );
  }

  const { estimate, comparables, provider } = lookup;
  if (!estimate || !lead.miles || !lead.price) {
    return (
      <p ref={resultRef} tabIndex={-1} style={{ fontSize: 13, color: "var(--label-body)", outline: "none" }}>
        {!lead.miles || !lead.price
          ? `This listing has no ${lead.miles ? "asking price" : "mileage"}, so there's nothing to line similar cars up with. The estimate comes from the asking price instead.`
          : "Not enough similar cars to price this one against, so the estimate still comes from the asking price."}
      </p>
    );
  }

  return (
    <>
      <p ref={resultRef} tabIndex={-1} style={{ fontSize: 13, lineHeight: 1.5, color: "var(--label-body)", outline: "none" }}>
        The middle half of {estimate.count} {estimate.source}, adjusted to this car&apos;s year and mileage, runs from{" "}
        <strong className="tabular" style={{ color: "var(--label)" }}>
          {formatCurrency(roundEstimate(estimate.low))} to {formatCurrency(roundEstimate(estimate.high))}
        </strong>
        .{estimate.count < SMALL_GROUP && " That's a small group, so treat it as a rough guide."}
      </p>
      <PriceByMileage car={{ year: lead.year ?? null, miles: lead.miles, price: lead.price }} estimate={estimate} comparables={comparables} />
      <p style={{ fontSize: 12, color: "var(--label-secondary)", marginTop: 10 }}>
        {provider === "Sample data"
          ? "Simulated listings, not real cars. With real ones, you look these up one car at a time."
          : `Last listed prices from ${provider}, not sale prices.`}
      </p>
    </>
  );
}

/** The most round numbers that fit in a range without going over `most`: always at least two when `most` is three or more. */
function ticks(min: number, max: number, most: number): number[] {
  const power = 10 ** Math.floor(Math.log10((max - min) / most));
  const options = [1, 2, 2.5, 5, 10].map((size) => {
    const step = size * power;
    const first = Math.ceil(min / step);
    return Array.from({ length: Math.floor(max / step) - first + 1 }, (_, index) => (first + index) * step);
  });
  return options.find((marks) => marks.length <= most)!;
}

const compactPrice = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const compactMiles = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Listed price against mileage: similar cars in gray, this one in color, and its estimated range where it belongs. */
function PriceByMileage({ car, estimate, comparables }: { car: { year: number | null; miles: number; price: number }; estimate: MarketEstimate; comparables: Comparable[] }) {
  const [near, setNear] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const tableId = useId();

  const prices = [...comparables.map(({ price }) => price), car.price, estimate.low, estimate.high];
  const allMiles = [...comparables.map(({ miles }) => miles), car.miles];
  // At least a few percent of room, so identical prices still get an axis.
  const pad = Math.max((Math.max(...prices) - Math.min(...prices)) * 0.08, car.price * 0.02);
  const [yMin, yMax] = [Math.min(...prices) - pad, Math.max(...prices) + pad];
  const [xMin, xMax] = [Math.min(...allMiles) * 0.7, Math.max(...allMiles) * 1.06];
  const x = (miles: number) => ((miles - xMin) / (xMax - xMin)) * 100;
  const y = (price: number) => ((price - yMin) / (yMax - yMin)) * 100;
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
  const rows = [...comparables.map((comp) => ({ ...comp, ours: false })), { ...car, ours: true }].sort((a, b) => a.price - b.price);

  return (
    <figure aria-label="Listed price by mileage" style={{ margin: "14px 0 0" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 16px", marginBottom: 10, fontSize: 12, color: "var(--label-secondary)" }}>
        <Key swatch={<span style={{ width: 9, height: 9, borderRadius: 999, background: "var(--tint)" }} />}>This car&apos;s asking price</Key>
        <Key swatch={<span style={{ width: 4, height: 14, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.45)" }} />}>Estimated range</Key>
        <Key swatch={<span style={{ width: 8, height: 8, borderRadius: 999, background: "var(--chart-context)" }} />}>Similar cars</Key>
        <button type="button" className="btn btn-sm btn-plain pressable" style={{ marginLeft: "auto" }} aria-expanded={asTable} aria-controls={tableId} onClick={() => setAsTable((open) => !open)}>
          {asTable ? "Hide table" : "Show as table"}
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 8 }}>
        <div aria-hidden="true" className="tabular" style={{ position: "relative", width: 44, fontSize: 11, color: "var(--label-secondary)" }}>
          {ticks(yMin, yMax, 4).map((price) => (
            <span key={price} style={{ position: "absolute", right: 0, bottom: `${y(price)}%`, transform: "translateY(50%)" }}>
              {compactPrice.format(price)}
            </span>
          ))}
        </div>
        <div
          role="img"
          aria-label={`This car asks ${formatCurrency(car.price)} at ${formatMiles(car.miles)}. Similar cars suggest ${formatCurrency(roundEstimate(estimate.low))} to ${formatCurrency(roundEstimate(estimate.high))}. The table has all ${comparables.length} of them.`}
          onPointerDown={pick}
          onPointerMove={pick}
          // A finger leaves the moment it lifts; keep what it tapped until the next tap.
          onPointerLeave={(event) => event.pointerType !== "touch" && setNear(null)}
          style={{ position: "relative", height: 210, borderBottom: "1px solid var(--separator-strong)", touchAction: "pan-y" }}
        >
          {ticks(yMin, yMax, 4).map((price) => (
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
          {ticks(xMin, xMax, 3).map((miles) => (
            <span key={miles} style={{ position: "absolute", left: `${x(miles)}%`, transform: `translateX(-${x(miles)}%)`, whiteSpace: "nowrap" }}>
              {compactMiles.format(miles)} mi
            </span>
          ))}
        </div>
      </div>

      <div id={tableId} hidden={!asTable} style={{ maxHeight: 220, overflowY: "auto", marginTop: 12 }}>
        <table className="tabular" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, color: "var(--label-body)" }}>
          <caption className="sr-only">This car and {comparables.length} similar ones, cheapest first</caption>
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
            {rows.map(({ year, miles, price, ours }, index) => (
              <tr key={index} style={ours ? { fontWeight: 600, color: "var(--label)" } : undefined}>
                {[ours ? `${year ?? ""} (this car)`.trim() : year, formatMiles(miles), formatCurrency(price)].map((cell, column) => (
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
