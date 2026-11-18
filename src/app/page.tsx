import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteNav } from "@/components/marketing/SiteNav";
import { ClosingCta } from "@/components/marketing/landing/ClosingCta";
import { Faq } from "@/components/marketing/landing/Faq";
import { Features } from "@/components/marketing/landing/Features";
import { FeedPreview } from "@/components/marketing/landing/FeedPreview";
import { Hero } from "@/components/marketing/landing/Hero";
import { HowItWorks } from "@/components/marketing/landing/HowItWorks";
import { Principles } from "@/components/marketing/landing/Principles";
import "@/components/marketing/landing/sections.css";

/**
 * Marketing copy describes only what the product does today: licensed provider
 * data, formula scores labeled as estimates, and no invented customers or
 * usage numbers. Sample cars are scored by the app's own code (sampleListings).
 */
export default function Home() {
  return (
    <>
      <SiteNav overDark />
      <main style={{ background: "var(--bg-base)", overflowX: "clip" }}>
        <Hero />
        <FeedPreview />
        <Principles />
        <HowItWorks />
        <Features />
        <Faq />
        <ClosingCta />
      </main>
      <SiteFooter />
    </>
  );
}
