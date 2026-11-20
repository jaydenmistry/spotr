"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";

/**
 * A two-position switch. The thumb springs across while its icon turns into
 * the next one, all in CSS since this sits on every page. The new theme
 * reveals from the thumb.
 */
export function ThemeToggle({ label = true }: { label?: boolean }) {
  const { theme, setTheme } = useTheme();
  const isLight = theme === "light";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!isLight}
      aria-label="Dark mode"
      className="pressable hover-fill"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setTheme(isLight ? "dark" : "light", { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
      }}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        width: "100%",
        padding: "8px 10px",
        borderRadius: "var(--radius-sm)",
        border: "none",
        background: "transparent",
        color: "var(--label-secondary)",
        fontSize: 13,
        fontWeight: 500,
        cursor: "pointer",
      }}
    >
      {label && <span>Dark mode</span>}
      <span
        style={{
          position: "relative",
          width: 44,
          height: 26,
          borderRadius: 999,
          background: isLight ? "rgba(var(--ink-rgb), 0.16)" : "var(--tint-strong)",
          transition: "background-color 240ms ease",
          flexShrink: 0,
        }}
      >
        <span className="theme-thumb" data-light={isLight}>
          <Sun size={13} strokeWidth={2.5} />
          <Moon size={12} strokeWidth={2.5} />
        </span>
      </span>
    </button>
  );
}
