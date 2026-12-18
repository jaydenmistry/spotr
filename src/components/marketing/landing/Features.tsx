import { Check, Clock, Eye, StickyNote } from "lucide-react";
import "./features.css";

/** What the app does beyond the feed. Each tile sketches the real feature; nothing here is a roadmap item. */
export function Features() {
  return (
    <section id="product" className="lp-section">
      <div className="lp-reveal">
        <p className="t-eyebrow lp-eyebrow">Product</p>
        <h2 className="lp-h2">Built for the way buyers actually work.</h2>
      </div>
      <div className="bento">
        <article className="tile tile-wide lp-reveal">
          <div className="tile-keys" aria-hidden="true">
            {["J", "K", "W", "P", "/", "⌘K"].map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
          </div>
          <h3 className="t-title3">Fly through the feed</h3>
          <p>Move, watch, pass, and search without touching the mouse. One shortcut opens any page, car, or action. No single key can spend money or skip a step that matters.</p>
        </article>

        <article className="tile lp-reveal">
          <ul className="tile-list" aria-hidden="true">
            <li data-tone="red">
              <Clock size={14} /> Call about service records <span>2h late</span>
            </li>
            <li data-tone="yellow">
              <Clock size={14} /> Send offer range <span>in 3h</span>
            </li>
            <li>
              <Check size={14} /> Book the inspection <span>done</span>
            </li>
          </ul>
          <h3 className="t-title3">Late follow-ups come first</h3>
          <p>Give each deal a next step and a due date. Overdue ones lead the list when you sign in.</p>
        </article>

        <article className="tile lp-reveal">
          <div className="tile-chat" aria-hidden="true">
            <span>Is there room in the price?</span>
            <span>A little, for a quick sale. What did you have in mind?</span>
          </div>
          <h3 className="t-title3">Rehearse the call</h3>
          <p>Practice the conversation with an AI playing the seller. Nothing is ever sent.</p>
        </article>

        <article className="tile lp-reveal">
          <div className="tile-tags" aria-hidden="true">
            <span data-tone="blue">Provider data</span>
            <span data-tone="purple">Spotr estimate</span>
            <span data-tone="green">Your setting</span>
          </div>
          <h3 className="t-title3">Know where a number came from</h3>
          <p>Prices, estimates, and your own settings each carry a tag. Tap it to see the assumption behind it.</p>
        </article>

        <article className="tile lp-reveal">
          <ul className="tile-list tile-trail" aria-hidden="true">
            <li>
              <Eye size={14} /> Added to watchlist
            </li>
            <li>
              <StickyNote size={14} /> Note added
            </li>
            <li data-tone="green">
              <Check size={14} /> Recorded offer of $112,000
            </li>
          </ul>
          <h3 className="t-title3">A record of every decision</h3>
          <p>Offers, notes, stage changes, and the reason behind each pass, in order.</p>
        </article>
      </div>
    </section>
  );
}
