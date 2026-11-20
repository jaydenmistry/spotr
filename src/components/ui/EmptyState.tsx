import type { LucideIcon } from "lucide-react";

/** Centered empty/error state: an icon that settles in, a title, guidance, an action. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  tone = "var(--tint-text)",
}: {
  icon: LucideIcon;
  title: React.ReactNode;
  body?: React.ReactNode;
  action?: React.ReactNode;
  tone?: string;
}) {
  return (
    <div
      className="rise-in"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
        padding: "64px 24px",
        borderRadius: "var(--radius-lg)",
        background: "var(--bg-card)",
        border: "1px solid var(--separator)",
        textAlign: "center",
      }}
    >
      <span
        className="pop-in"
        style={{
          width: 56,
          height: 56,
          borderRadius: 18,
          display: "grid",
          placeItems: "center",
          marginBottom: 6,
          color: tone,
          background: `color-mix(in srgb, ${tone} 12%, transparent)`,
        }}
      >
        <Icon style={{ width: 26, height: 26 }} />
      </span>
      <p className="t-headline" style={{ color: "var(--label)" }}>{title}</p>
      {body && (
        <p className="t-subhead" style={{ color: "var(--label-secondary)", maxWidth: 420 }}>
          {body}
        </p>
      )}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}
