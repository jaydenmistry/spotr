"use client";

import { Clock, ExternalLink, Eye, Gauge, MapPin, MoveRight, TrendingDown, TrendingUp } from "lucide-react";
import Image from "next/image";
import AskingPosition from "./AskingPosition";
import ValueTrendGraph from "./ValueTrendGraph";
import {
  formatCurrency,
  formatDistance,
  formatMiles,
  formatSignedCurrency,
  formatSignedPercent,
  getVehicleTitle,
  getVehicleAnalytics,
  hasVinAndLink,
  type LeadRecord,
} from "@/lib/vehicleAnalytics";
import { safePhotoUrl, isSafeHttpUrl } from "@/lib/url";
import { isTerminalStage } from "@/lib/stages";
import { isFixtureLead, roundEstimate } from "@/lib/opportunity";
import { getFollowUpStatus } from "@/lib/followUp";

// The projection comes from fixed rules, so it's worded as one, never as market movement.
const OUTLOOK = {
  Appreciating: { label: "Projected up", icon: TrendingUp, color: "var(--green)" },
  Flat: { label: "Projected flat", icon: MoveRight, color: "var(--label-secondary)" },
  Depreciating: { label: "Projected down", icon: TrendingDown, color: "var(--orange)" },
};

export default function LeadCard({
  lead,
  onClick,
  now,
}: {
  lead: LeadRecord;
  onClick: () => void;
  /** Shared clock from the page. Omitted (inventory grid) it falls back to the
   *  helper's own `new Date()`; supplied, every follow-up readout on the page
   *  is evaluated against the same instant. */
  now?: Date;
}) {
  const analytics = getVehicleAnalytics(lead);
  const outlook = OUTLOOK[analytics.movement];
  const value = roundEstimate(analytics.estimatedMarketValue);
  const spread = lead.price ? value - lead.price : 0;
  const photoUrl = safePhotoUrl(lead.photo_url);
  // Overdue is the only follow-up state loud enough for a card badge; the
  // shared helper already exempts passed/terminal leads.
  const isOverdue = getFollowUpStatus(lead, now) === "overdue";

  return (
    // The whole card opens the dossier for a mouse. The keyboard and screen
    // readers use the title button, whose click bubbles up to the same handler.
    <div
      onClick={onClick}
      className="hover-lift opportunity-card"
      style={{
        marginBottom: 10,
        cursor: "pointer",
        borderRadius: "var(--radius-lg)",
        overflow: "hidden",
        background: "var(--bg-card)",
        border: "1px solid var(--separator)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {/* Photo */}
      <div className="card-photo" style={{ position: "relative", height: 150, overflow: "hidden", background: "var(--bg-surface)" }}>
        {photoUrl ? (
          <Image
            src={photoUrl}
            referrerPolicy="no-referrer"
            alt={getVehicleTitle(lead)}
            fill
            unoptimized
            sizes="300px"
            style={{ objectFit: "cover" }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              height: "100%",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--label-secondary)",
              background: "linear-gradient(135deg, var(--bg-surface), var(--bg-elevated))",
            }}
          >
            No photo available
          </div>
        )}

        {/* Price badge */}
        <div
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            background: "rgba(var(--base-rgb), 0.85)",
            backdropFilter: "blur(8px)",
            borderRadius: "var(--radius-sm)",
            padding: "3px 9px",
            fontSize: 12,
            fontWeight: 700,
            color: "var(--label)",
            border: "1px solid var(--separator-strong)",
          }}
        >
          <span style={{ fontWeight: 500, opacity: 0.75, marginRight: 4 }}>Asking</span>
          {formatCurrency(lead.price)}
        </div>

        {/* Something to check the car against; Spotr doesn't verify it itself. */}
        {(isFixtureLead(lead) || hasVinAndLink(lead)) && (
          <div
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              display: "flex",
              alignItems: "center",
              gap: 4,
              background: "rgba(var(--base-rgb), 0.85)",
              backdropFilter: "blur(8px)",
              borderRadius: "var(--radius-sm)",
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--label)",
              border: "1px solid var(--separator-strong)",
            }}
          >
            {isFixtureLead(lead) ? "Sample" : "VIN + link"}
          </div>
        )}

        {/* Feed decisions are visible on every surface. Pass outranks Watch,
            and closed-out leads (Acquired/Lost) drop the badge — matching the
            feed's Watching tab and the TopStats count. */}
        {!lead.passedAt && lead.watchedAt && !isTerminalStage(lead.stage) && (
          <div
            style={{
              position: "absolute",
              bottom: 8,
              left: 8,
              display: "flex",
              alignItems: "center",
              gap: 4,
              background: "rgba(var(--base-rgb), 0.85)",
              backdropFilter: "blur(8px)",
              borderRadius: "var(--radius-sm)",
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--tint-text)",
              border: "1px solid rgba(var(--tint-rgb), 0.35)",
            }}
          >
            <Eye style={{ width: 11, height: 11 }} aria-hidden="true" />
            Watching
          </div>
        )}
        {lead.passedAt && (
          <div
            style={{
              position: "absolute",
              bottom: 8,
              left: 8,
              background: "rgba(var(--base-rgb), 0.85)",
              backdropFilter: "blur(8px)",
              borderRadius: "var(--radius-sm)",
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--red)",
              border: "1px solid rgba(var(--red-rgb), 0.3)",
            }}
          >
            Passed in feed
          </div>
        )}

        {/* Overdue follow-up — bottom-right so it never collides with the
            watch/pass badges bottom-left. Icon + text, not color alone. */}
        {isOverdue && (
          <div
            role="status"
            aria-label="Follow-up overdue"
            style={{
              position: "absolute",
              bottom: 8,
              right: 8,
              display: "flex",
              alignItems: "center",
              gap: 4,
              background: "rgba(var(--base-rgb), 0.85)",
              backdropFilter: "blur(8px)",
              borderRadius: "var(--radius-sm)",
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--red)",
              border: "1px solid rgba(var(--red-rgb), 0.4)",
            }}
          >
            <Clock style={{ width: 11, height: 11 }} aria-hidden="true" />
            Overdue
          </div>
        )}
      </div>

      {/* Body */}
      <div style={{ padding: "12px 12px 14px" }}>
        <h2 style={{ marginBottom: 8, fontSize: 13, lineHeight: 1.47 }}>
          <button
            type="button"
            aria-label={`Open dossier for ${getVehicleTitle(lead)}`}
            style={{
              display: "block",
              width: "100%",
              padding: 0,
              border: "none",
              background: "none",
              font: "inherit",
              fontWeight: 600,
              letterSpacing: "inherit",
              textAlign: "left",
              color: "var(--label)",
              cursor: "pointer",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {getVehicleTitle(lead)}
          </button>
        </h2>

        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--label-secondary)" }}>
            <Gauge style={{ width: 11, height: 11, color: "var(--label-secondary)", flexShrink: 0 }} />
            {formatMiles(lead.miles)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--label-secondary)" }}>
            <MapPin style={{ width: 11, height: 11, color: "var(--label-secondary)", flexShrink: 0 }} />
            {formatDistance(lead.distanceMiles)}{lead.city || lead.state ? ` · ${lead.city}, ${lead.state}` : ""}
          </div>
        </div>

        {/* Analyzer box */}
        <div
          style={{
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--separator)",
            background: "rgba(var(--ink-rgb), 0.025)",
            padding: "10px 10px 8px",
          }}
        >
          {/* Header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "var(--tint-text)",
              }}
            >
              Listing analyzer
            </span>
            <span
              style={{
                borderRadius: 999,
                padding: "2px 8px",
                fontSize: 11,
                fontWeight: 600,
                background: "rgba(var(--tint-rgb), 0.15)",
                color: "var(--tint-text)",
              }}
            >
              Estimate
            </span>
          </div>

          {/* Fair value */}
          <div
            style={{
              borderRadius: "var(--radius-sm)",
              background: spread > 0 ? "rgba(var(--green-rgb), 0.07)" : "var(--fill)",
              border: `1px solid ${spread > 0 ? "rgba(var(--green-rgb), 0.15)" : "var(--separator)"}`,
              padding: "7px 10px",
              marginBottom: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, color: "var(--label-secondary)" }}>Spotr est. value</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--label)" }}>
                {formatCurrency(value)}
              </span>
            </div>
            <p
              style={{
                marginTop: 3,
                fontSize: 11,
                fontWeight: 600,
                color: spread > 0 ? "var(--green)" : "var(--label-secondary)",
              }}
            >
              {formatSignedCurrency(spread)} vs asking · {lead.market ? "similar cars" : "heuristic"}
            </p>
          </div>

          {lead.market && lead.price ? (
            <AskingPosition asking={lead.price} market={lead.market} />
          ) : (
            <>
              {/* Trend */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 600, color: "var(--label)" }}>
                  <outlook.icon style={{ width: 13, height: 13, color: outlook.color }} aria-hidden="true" />
                  {outlook.label} · 12 months
                </div>
                <span style={{ fontSize: 11, fontWeight: 600, color: outlook.color }}>
                  {formatSignedCurrency(roundEstimate(analytics.projectedChangeDollars))}
                </span>
              </div>

              <ValueTrendGraph changePercent={analytics.projectedChangePercent} />

              <div
                style={{
                  marginTop: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 11,
                  color: "var(--label-secondary)",
                }}
              >
                {/* Heuristic label, not a comp count — getVehicleAnalytics has no real comps. */}
                <span>Projection is a heuristic, not market data</span>
                <span>{formatSignedPercent(analytics.projectedChangePercent)}</span>
              </div>
            </>
          )}

          {isSafeHttpUrl(lead.vdp_url) && (
            <a
              href={lead.vdp_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
              style={{
                marginTop: 10,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                borderRadius: 999,
                background: "rgba(var(--tint-rgb), 0.12)",
                padding: "7px 12px",
                fontSize: 12,
                fontWeight: 600,
                color: "var(--tint-text)",
                textDecoration: "none",
              }}
              className="pressable hover-fill"
            >
              {isFixtureLead(lead) ? "Photo credit" : "Verify listing"} <ExternalLink style={{ width: 11, height: 11 }} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
