import { ChevronDown } from "lucide-react";

const FAQS = [
  {
    q: "What problem does Spotr solve?",
    a: "Buying desks lose good cars to slow, scattered workflows. Spotr ranks opportunities against what you actually buy, lays out the economics, and keeps follow-ups from going cold, in one place.",
  },
  {
    q: "Where do the listings come from?",
    a: "From a licensed vehicle-data provider, through its official API. Spotr does not scrape marketplaces, automate logins, or work around any site's terms. The feed shows each listing's source and when Spotr found it.",
  },
  {
    q: "Are the scores and values real appraisals?",
    a: "No, and Spotr labels them that way. Scores, estimated ranges, and max offers come from a transparent formula. They're planning estimates, never a market quote.",
  },
  {
    q: "Does this replace our CRM?",
    a: "No. Spotr focuses on the acquisition side: finding cars, deciding which are worth pursuing, and moving them through to purchase.",
  },
  {
    q: "Can my whole team use it?",
    a: "Yes. An admin invites people with a link, and makes each one a member or an admin. Everyone works from the same cars and buy box, and you can see who's on each car.",
  },
  {
    q: "Can I try it before talking to anyone?",
    a: "Yes. The demo opens the app in a private workspace with made-up cars and teammates, no account needed. Nobody else can see what you change, and it's deleted after a day. One difference: in the demo, similar cars are already filled in for every car. With real listings, you look them up one car at a time.",
  },
  {
    q: "How do I get access?",
    a: "Request access with a few details about your dealership. We'll reach out to set up your workspace and walk your desk through the feed, the dossier, and the pipeline.",
  },
];

/** Native disclosure widgets that share a name, so opening one closes the others. */
export function Faq() {
  return (
    <section id="faq" className="lp-section" style={{ maxWidth: 820 }}>
      <div className="lp-reveal">
        <p className="t-eyebrow lp-eyebrow">FAQ</p>
        <h2 className="lp-h2">Questions, answered plainly.</h2>
      </div>
      <div style={{ marginTop: 32 }}>
        {FAQS.map(({ q, a }, index) => (
          <details key={q} name="faq" className="faq" open={index === 0}>
            <summary>
              <h3 className="t-headline">{q}</h3>
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
