import { CarPhoto } from "@/components/marketing/CarPhoto";
import { ScoreRing } from "@/components/ui/ScoreRing";
import type { BuyBoxPriority } from "@/lib/buyBox";
import { SOURCE_LABELS, type SourcedValue } from "@/lib/opportunity";
import { DEMO_BUY_BOX } from "@/lib/demoCars";
import { rankSamples, type RankedSample } from "@/lib/sampleListings";
import { STAGE_COLORS, tone } from "@/lib/ui/colors";
import { formatCurrency, formatMiles } from "@/lib/vehicleAnalytics";
import "./story.css";

const RANKED = rankSamples();
const byMake = (make: string) => RANKED.find(({ lead }) => lead.make === make) as RankedSample;

const STEPS = [
  {
    eyebrow: "Define",
    title: "Tell Spotr what your desk buys.",
    copy: "Set years, mileage, price band, and which makes matter. Every car in your feed is scored against it. Change it, and the feed re-ranks.",
    visual: <BuyBoxCard />,
  },
  {
    eyebrow: "Discover",
    title: "A feed ranked by fit, not by noise.",
    copy: "Listings arrive scored and sorted. Watch the promising ones, pass on the rest with a reason, and undo a pass anytime.",
    visual: <FeedCard />,
  },
  {
    eyebrow: "Decide",
    title: "The whole case for a car, on one sheet.",
    copy: "Asking price, estimated retail, and a conservative max offer, with every figure tagged with where it came from.",
    visual: <DossierCard />,
  },
  {
    eyebrow: "Acquire",
    title: "Nothing slips through the cracks.",
    copy: "Move deals across six stages, schedule the next step, log offers, and see what's overdue the moment you sign in.",
    visual: <PipelineCard />,
  },
];

/** A deck: the copy scrolls past while each step's card slides over the last one (story.css). */
export function HowItWorks() {
  return (
    <section id="how-it-works" className="lp-section">
      <div className="lp-reveal">
        <p className="t-eyebrow lp-eyebrow">How it works</p>
        <h2 className="lp-h2">From criteria to keys, in four moves.</h2>
      </div>
      <div className="story">
        {STEPS.map((step, index) => (
          <div key={step.eyebrow} className="story-step" style={{ ["--step" as string]: index + 1 }}>
            <div className="story-copy">
              <p className="t-eyebrow">
                {index + 1} · {step.eyebrow}
              </p>
              <h3 className="t-title1">{step.title}</h3>
              <p>{step.copy}</p>
            </div>
            <div className="story-card">{step.visual}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function CardHeader({ title }: { title: string }) {
  return (
    <div className="story-card-header">
      <p className="t-headline">{title}</p>
      <span className="sample-tag">Sample data</span>
    </div>
  );
}

const PRIORITY_COLORS: Record<BuyBoxPriority, string> = { Core: "var(--green)", Opportunistic: "var(--blue)", Avoid: "var(--red)" };

function BuyBoxCard() {
  const box = DEMO_BUY_BOX;
  const rows = [
    ["Years", `${box.yearMin} – ${box.yearMax}`],
    ["Max mileage", formatMiles(box.maxMileage)],
    ["Asking price", `${formatCurrency(box.acquisitionMin)} – ${formatCurrency(box.acquisitionMax)}`],
    ["Target gross", formatCurrency(box.targetMinGross)],
    ["Radius", `${box.radiusMiles} mi`],
  ];
  return (
    <>
      <CardHeader title="Buy box" />
      <dl className="story-rows">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="tabular">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="story-chips">
        {box.makeRules.map(({ make, priority }) => (
          <span key={make} style={{ color: PRIORITY_COLORS[priority], background: tone(PRIORITY_COLORS[priority], 8) }}>
            {make} · {priority}
          </span>
        ))}
      </div>
    </>
  );
}

function FeedCard() {
  return (
    <>
      <CardHeader title="Opportunity Feed" />
      <div className="story-feed">
        {RANKED.slice(0, 3).map(({ lead, photo, assessment }) => (
          <div key={lead.id}>
            <span className="story-thumb">
              <CarPhoto photo={photo} sizes="150px" alt="" />
            </span>
            <span>
              <span className="story-car">{lead.listingTitle}</span>
              <span className="story-meta tabular">
                Asking {formatCurrency(lead.price)}
                <br />
                Max offer {formatCurrency(assessment.maxOffer.amount)} est.
              </span>
            </span>
            <ScoreRing score={assessment.finalOpportunityScore} size={50} />
          </div>
        ))}
      </div>
    </>
  );
}

function DossierCard() {
  const { lead, photo, assessment } = byMake("Porsche");
  const { inputs, amount } = assessment.maxOffer;
  const rows: [string, SourcedValue][] = [
    ["Est. retail, low end", inputs.conservativeRetail],
    ["Reconditioning", inputs.recon],
    ["Transport", inputs.transport],
    ["Uncertainty buffer", inputs.uncertaintyBuffer],
    ["Target gross", inputs.targetGross],
  ];
  return (
    <>
      <div className="story-photo" data-theme="dark">
        <CarPhoto photo={photo} sizes="(max-width: 900px) 100vw, 560px" />
        <div>
          <p className="t-headline">{lead.listingTitle}</p>
          <p className="tabular">Asking {formatCurrency(lead.price)}</p>
        </div>
        <span className="sample-tag">Sample data</span>
      </div>
      <dl className="story-rows">
        {rows.map(([label, { source, value }], index) => (
          <div key={label}>
            <dt>
              {label} <span>{SOURCE_LABELS[source]}</span>
            </dt>
            <dd className="tabular">
              {index > 0 && "− "}
              {formatCurrency(value)}
            </dd>
          </div>
        ))}
        <div className="story-total">
          <dt>Recommended max offer</dt>
          <dd className="tabular">{formatCurrency(amount)}</dd>
        </div>
      </dl>
    </>
  );
}

function PipelineCard() {
  const columns = [
    { stage: "New Leads", cars: [byMake("McLaren"), byMake("Toyota")], note: null },
    { stage: "Contacted", cars: [byMake("Porsche")], note: "Follow-up overdue" },
    { stage: "Offer Made", cars: [byMake("Ferrari")], note: "Call back at 3 PM" },
  ];
  return (
    <>
      <CardHeader title="Pipeline" />
      <div className="story-board">
        {columns.map(({ stage, cars, note }) => (
          <div key={stage} style={{ ["--stage" as string]: STAGE_COLORS[stage] }}>
            <p>{stage}</p>
            {cars.map(({ lead, photo }) => (
              <div key={lead.id} className="story-deal">
                <span className="story-thumb">
                  <CarPhoto photo={photo} sizes="170px" alt="" />
                </span>
                <span className="story-car">{lead.model}</span>
                <span className="story-meta tabular">{formatCurrency(lead.price)}</span>
                {note && <span className="story-note" data-late={note.includes("overdue")}>{note}</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
