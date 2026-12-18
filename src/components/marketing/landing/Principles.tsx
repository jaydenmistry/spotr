import { Gauge, Scale, ShieldCheck, type LucideIcon } from "lucide-react";

const PRINCIPLES: { icon: LucideIcon; title: string; copy: string }[] = [
  {
    icon: Gauge,
    title: "Every score shows its math.",
    copy: "Five factors, the points each one earned, and any risk deductions. No black box.",
  },
  {
    icon: Scale,
    title: "Asking is never an estimate.",
    copy: "Listing prices, Spotr estimates, and your own offers are labeled apart, so nobody mistakes one for another.",
  },
  {
    icon: ShieldCheck,
    title: "Sourced the right way.",
    copy: "Listings come through a licensed provider's official API. The feed and the dossier show each one's source.",
  },
];

export function Principles() {
  return (
    <section className="lp-section principles">
      {PRINCIPLES.map(({ icon: Icon, title, copy }) => (
        <div key={title} className="lp-reveal">
          <Icon size={22} aria-hidden="true" />
          <h2 className="t-title3">{title}</h2>
          <p>{copy}</p>
        </div>
      ))}
    </section>
  );
}
