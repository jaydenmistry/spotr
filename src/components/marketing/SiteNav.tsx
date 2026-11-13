"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SpotrLogo } from "@/components/ui/SpotrLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

// Root-relative so the links work from every marketing page, not just "/".
export const NAV_LINKS = [
  { label: "How it works", href: "/#how-it-works" },
  { label: "Product", href: "/#product" },
  { label: "FAQ", href: "/#faq" },
];

const FLOAT_AFTER = 24;

/**
 * Marketing-site navigation: bare text over the top of the page that gathers
 * into a floating pill once you scroll. `overDark` is for pages that open on a
 * dark photo: the bar keeps light text there even in the light theme.
 */
export function SiteNav({ overDark = false }: { overDark?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > FLOAT_AFTER);
      setPastHero(window.scrollY > window.innerHeight * 0.75);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header className="lp-nav-wrap" data-theme={overDark && !pastHero ? "dark" : undefined}>
      <nav aria-label="Primary" className="lp-nav" data-floating={scrolled}>
        <Link href="/" aria-label="Spotr home" className="pressable" style={{ textDecoration: "none" }}>
          <SpotrLogo size={30} />
        </Link>
        <div className="hide-compact" style={{ display: "flex", gap: 4 }}>
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="pressable hover-fill hover-label" style={{ padding: "7px 12px", borderRadius: 999, fontSize: 14, fontWeight: 500, color: "var(--label-secondary)", textDecoration: "none" }}>
              {link.label}
            </Link>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ width: 64 }}>
            <ThemeToggle label={false} />
          </div>
          <Link href="/login" className="btn btn-sm btn-plain pressable hide-compact">Sign in</Link>
          <Link href="/request-access" className="btn btn-sm btn-primary pressable">
            Request access
          </Link>
        </div>
      </nav>
    </header>
  );
}
