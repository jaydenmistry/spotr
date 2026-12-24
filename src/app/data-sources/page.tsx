import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/LegalPage";
import { PHOTO_CREDITS } from "@/lib/photos";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Data sources",
  description: "Where Spotr's listings come from, how fresh they are, and how its estimates are made.",
};

export default function DataSourcesPage() {
  return (
    <LegalPage
      eyebrow="Data sources"
      title="Where the data comes from."
      intro="Every number in Spotr is either provider data or a labeled Spotr estimate. Here's how each kind is sourced."
    >
      <h2>Listings</h2>
      <p>
        Spotr pulls active vehicle listings from <strong>Marketcheck</strong>, a licensed automotive data provider,
        through its official API. Your team chooses the search area (ZIP code and radius) and how many listings to pull.
        Most of them are dealers&apos; own inventory, and Spotr doesn&apos;t confirm who the seller is. Listings are
        de-duplicated by VIN.
      </p>
      <p>
        The feed and the dossier show each listing&apos;s <strong>source</strong>, a link to the original listing when one is available, and when
        Spotr found it. &ldquo;Found by Spotr&rdquo; is the date we ingested the listing — not how long the vehicle has
        been for sale.
      </p>

      <h2>Prices</h2>
      <ul>
        <li>
          <strong>Asking price</strong> is the listing&apos;s price as supplied by the provider.
        </li>
        <li>
          <strong>Estimated retail range, max offer, and scenarios</strong> are Spotr estimates, labeled as such
          wherever they appear.
        </li>
        <li>
          <strong>Your offers</strong> are what your team records — kept separate from Spotr&apos;s estimates.
        </li>
      </ul>

      <h2>Scores and estimates</h2>
      <p>
        Opportunity scores come from a transparent, deterministic heuristic that weighs buy-box fit, estimated margin,
        price advantage, data confidence, and freshness. Every score shows its point breakdown and any risk deductions.
        Confidence reflects how complete a listing&apos;s data is — it is not a statistical confidence interval.
      </p>

      <p>
        For one car you choose, Spotr can ask Marketcheck for similar cars that dealers stopped listing in the last 90 days, and
        show the middle half of their last listed prices, adjusted to this car&apos;s year and mileage. Those are dealers&apos; listed
        prices, not sale prices, and the results aren&apos;t stored. Until you do, the estimate is based on the asking price itself,
        and tapping its label says so.
      </p>

      <h2>What Spotr doesn&apos;t do</h2>
      <div className="prose-callout">
        <p>
          Spotr does not scrape websites, automate logins, bypass CAPTCHAs, or automate Facebook Marketplace or
          Craigslist. New sources are added only through licensed feeds, official APIs, approved partners, or data your
          dealership imports itself.
        </p>
      </div>

      <h2>Sample data</h2>
      <p>
        The demo and the previews on this site use made-up cars. Their prices were chosen to show how scoring works, and the similar
        cars they&apos;re compared with are simulated. Only the photos are real. Sample cars are never mixed into a dealership&apos;s
        workspace.
      </p>

      <h2 id="photos">Photos</h2>
      <p>
        The photos on this site are openly licensed, and we&apos;re grateful to the people who took them. They&apos;ve been cropped,
        color-graded, and in places retouched (a license plate blurred, a sign removed). Our edited versions are shared under the same
        licenses. None of these cars is for sale here, and no carmaker or dealership shown is affiliated with Spotr.
      </p>
      <ul>
        {PHOTO_CREDITS.map((credit) => (
          <li key={credit.sourceUrl}>
            <a href={credit.sourceUrl}>{credit.subject}</a> by {credit.author}, <a href={credit.licenseUrl}>{credit.license}</a>
          </li>
        ))}
      </ul>

      <h2>Questions</h2>
      <p>
        Want more detail about a source or a calculation? Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
