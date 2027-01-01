# Spotr

**Acquisition intelligence for used-car buying desks.** Spotr pulls vehicle listings from a licensed data feed, ranks them against what a dealership actually wants to buy, and tracks each deal from first look to the lot.

**[Try the live demo](https://spotrcars.com/demo)** (no account needed) · [spotrcars.com](https://spotrcars.com) · [![CI](https://github.com/jaydenmistry/spotr/actions/workflows/ci.yml/badge.svg)](https://github.com/jaydenmistry/spotr/actions/workflows/ci.yml)

![The landing page: a scan finds the car that fits the buy box, then five sample cars re-rank as the target gross changes](docs/screenshots/landing.webp)

## What it does

A used-car manager spends a lot of their day scrolling listings and doing the same math in their head over and over. Spotr does that first pass for them.

- **Opportunity Feed.** Every listing gets a 0 to 100 score against the dealership's buy box (target years, mileage, radius, gross profit). The score breaks down into the factors behind it, so the buyer can see exactly why a car ranked where it did.
- **Similar cars.** Spotr prices a car against ones like it, and the dossier shows them on a chart, so the buyer can check the estimate themselves.
- **Dossier.** One sheet per vehicle with the asking price, Spotr's estimated retail range, a recommended max offer, risk flags, follow-ups, and a full activity history.
- **Pipeline.** A kanban board and a "needs attention" list for deals in progress, with overdue follow-ups pulled to the top.
- **Inventory.** A searchable, filterable grid of everything that's been pulled in.
- **Team.** An admin invites people with a link and makes each one a member or an admin, and resets a forgotten password the same way. There's a history of who changed what. Everyone works from the same cars, and you can see who's on each one or switch to just your own. You can hand your cars to a teammate, and an admin can move anyone's.
- **Command palette.** Press ⌘K (or Ctrl+K) to jump anywhere or run an action, plus `g` shortcuts for navigation.

![Opening the top car's dossier from the keyboard, checking its price against similar cars, handing it to a teammate, then jumping to the pipeline with ⌘K and pulling more sample listings](docs/screenshots/demo.webp)

| Dark (default) | Light |
| --- | --- |
| ![Opportunity Feed in dark mode](docs/screenshots/feed-dark.webp) | ![Opportunity Feed in light mode](docs/screenshots/feed-light.webp) |

These are from the demo, so the cars, prices and people are made up.

## Tech stack

| | |
| --- | --- |
| **App** | Next.js 16 (App Router), React 19, TypeScript in strict mode |
| **Data** | Prisma with SQLite, Marketcheck listings API |
| **Auth** | NextAuth (credentials and JWT) with bcrypt, role checks and revocable sessions |
| **UI** | Inline styles over CSS variables, `motion` for animation, lucide icons |
| **Testing** | Vitest and Testing Library for unit tests, Playwright for end-to-end and visual regression |
| **Ops** | Docker, Dokploy, GitHub Actions, optional Sentry |

## Design decisions

These are the calls I spent the most time on, and why I made them.

### Every number says where it came from

The most important rule in the app is that an estimate never looks like a price. A listing's asking price comes from the provider, while the retail range, max offer and score are Spotr's own heuristic. If those two ever get mixed up, a buyer could overpay for a car based on a number nobody actually quoted them.

So every value in the scoring code carries its source with it (`provider`, `comparables`, `heuristic`, `setting`, `assumption`, or `unavailable`), and the UI reads that label from the data instead of hardcoding it. You can see it in the screenshots above. Under each number it says where it's from, like "Demo listing," "23 similar sample cars" or "Spotr estimate." I also renamed the old "AI scoring" copy, since the scoring is a deterministic heuristic and calling it AI would've been misleading.

### A score you can open up

A single number is easy to ignore if you don't trust it. The Spotr score is built from five bands (buy box fit, margin, price advantage, confidence, and freshness), and clicking the score shows how many points each one contributed. Low-confidence results are labeled as low confidence instead of being hidden, because a buyer can still use a rough number as long as they know it's rough.

### Pricing a car against similar cars

The first version of the value estimate was just the asking price with a few fixed adjustments. The problem is that it always agrees with the seller, so a car listed $20,000 under the market looked the same as one listed at a fair price. Now Spotr takes a group of similar cars and works out how much a mile and a model year are worth for that model. Then it moves each of them to this car's year and mileage and takes the middle.

It uses medians instead of averages, since used-car listings always have a few salvage titles and typos in them, and one Accord listed for $310,000 shouldn't change what a normal one is worth. If there are fewer than eight similar cars, or this car is a lot older or more driven than all of them, it doesn't guess. It goes back to the old estimate and labels it that way.

I also wanted to measure it instead of just trusting it. So the tests build a simulated market of 1,000 cars where the real value of every car is known, and check how close the estimate gets. The typical error is under 3%, and it finds 93 of the 100 bargains hidden in there with 14 false alarms. When I tried it on seven other random markets it found 92 to 96, with 8 to 29 false alarms. The old version can't find any, because its estimate never goes more than 10% from the asking price. It's a simulated market, so that shows the method can handle messy listings, not how accurate it'd be on real prices. You can run it with `npx vitest run src/lib/valuation.test.ts --reporter=verbose`.

### Workspaces that can't see each other

Every dealership's cars, notes, offers and buy box live in their own workspace. The usual way to do that is to add a filter to every query, but then one forgotten filter shows someone else's data. So the API routes never get the normal database client. They get one that's already limited to the signed-in user's workspace ([`workspaceDb.ts`](src/lib/db/workspaceDb.ts)), and it adds the filter by itself.

The tests put two dealerships in one real SQLite database and try every endpoint from the wrong side. There's also a test that fails if a route ever reaches for the unlimited client.

The live demo runs on the same thing. Each visitor gets a workspace of their own with made-up cars and two made-up teammates, so they can change anything without affecting anyone else, and it deletes itself a day later.

### One-time links that are hard to leak

An admin adds someone by making a link and sending it to them. Whoever has that link can join the dealership, so it has to be treated like a password. The secret comes after the `#` in the URL, which is a part browsers never send to a server. So it doesn't show up in access logs, analytics, or the preview a chat app makes. The page reads it and sends it in the body of a request instead. The database only keeps a hash of it, so a leaked backup can't be used to join either. Each link works once, for 7 days, and an admin can cancel it.

Removing someone takes a bit more than deleting their account. It signs them out on their next click and puts their cars back to unassigned, with a note in each car's history. Deals they had in progress stay on the "needs attention" list, so they don't go quiet. If they were an admin, it also cancels every link they made, since otherwise they could've made a spare one and let themselves back in. There are tests for the awkward timing too, like an admin sending one last invite while they're being removed, or two admins removing each other at the same moment.

Password resets use the same kind of link, except it only lasts a day. An admin makes one for a teammate, and using it sets a new password and signs them out everywhere else. The catch is that whoever makes the link could open it themselves and sign in as that person. That's hard to avoid until Spotr can email the link to them directly, so it keeps a record instead. Every time someone joins, changes role, is removed or has their password reset, the team's history says who did it. Admins can read all of it but can't edit or delete any of it, everyone can see the entries about themselves, and it stays for 90 days even if the account is gone. The account that runs Spotr can't be reset with a link at all.

![The Team page with made-up people. An admin is about to remove someone, another person has a reset link waiting, and the history at the bottom says who did what](docs/screenshots/team.webp)

Being an admin only covers your own dealership. Reading the access requests that come in from the public site is a separate permission, and only the setup script can give it out.

### The landing page runs the real code

The preview on the landing page isn't a video or a mockup. It takes five sample cars and scores them with the same functions the app uses. So if you drag the target gross slider, the scores, the max offers and the order all change for the same reasons they would in the dashboard. The cars are labeled as samples, and a test makes sure none of them could be mistaken for a real listing.

### Apple's design guidelines as the reference

For the redesign I used Apple's Human Interface Guidelines as the reference point, since they're a well-documented system built for exactly this kind of dense, everyday tool. In practice that meant:

- **SF Pro on Apple devices, Onest everywhere else.** Apple devices use the SF Pro that's already built in, so they don't download any font at all. Other devices get Onest, an open-source typeface with a similar feel, which the site hosts itself so there's no request to Google. SF Pro can't be bundled with a website, so the link preview image is rendered from it ahead of time instead (`scripts/render-og-image.mjs`).
- **Semantic color tokens.** Colors are named by role, like `--label-secondary` or `--fill-hover`, instead of by hex value. Light and dark themes just swap the token values, with dark as the default.
- **Motion with a reason.** Animations use springs described the way Apple describes them, a bounce amount and a duration, and most have zero bounce. The dossier sheet can be dragged down to close. When you let go, it uses Apple's scroll-deceleration formula to work out where your flick would have landed and decides whether to close from that, and it rubber-bands when you drag past the top. Everything respects the "reduce motion" system setting.
- **Translucent materials** (blurred backgrounds) are only used on things that float over content, like the nav bars, sheets and toasts, so the page still has a clear sense of depth.

### Keyboard first, but safe

Buyers move through dozens of listings in a row, so the feed is fully keyboard driven: `j` and `k` to move, `w` to watch, `/` to search, `?` for the full list. Single-key shortcuts can be turned off in the help sheet, which is a WCAG requirement for people using speech input. I also made a rule that no shortcut can trigger a paid API pull or skip the "why are you passing on this car" prompt, since those are the two actions where a stray keypress would actually cost something.

![Command palette](docs/screenshots/command-palette.webp)

### Only compliant data sources

Listings come from Marketcheck's licensed API. Spotr doesn't scrape marketplaces, automate logins, or try to get around any site's terms, even where that would be easier. Each pull fans out into many metered requests, so pulls are rate-limited (10 per 10 minutes) and capped at 1,500 listings, and results are deduplicated by VIN. If a car is already in Spotr, pulling it again updates its price and mileage instead of adding it twice. Similar-car lookups for a real listing only happen when someone asks for one, there's a daily limit on them, and the results aren't saved. The public demo only uses made-up cars, so visitors never see provider data.

### Simple infrastructure on purpose

The app runs as a single Docker container with SQLite on a mounted volume. That's a deliberate choice for the current stage. It's one thing to deploy, back up and debug, and the rate limiter can stay in memory. The code notes where that would need to change (a shared store like Redis) if it ever runs on more than one server.

### Security that holds up

- **Roles checked on the server.** Admin-only routes re-check the user's role in the database on every request, so editing the session cookie doesn't get you anything.
- **Sessions that can be revoked.** Each user has a session version. Changing a password bumps it, which signs out every existing session on its next request. Idle sessions expire after 12 hours. If the check itself fails, like when the wifi drops or the database is busy, that doesn't count as signed out. The API doesn't answer until it works again, but the page stays where it is and keeps asking.
- **Strict CSP.** The dashboard, login, invite and reset pages use a per-request nonce, so a script that wasn't sent by the server can't run. Marketing pages stay statically generated with a separate policy, and a test checks the two don't drift apart.
- **Seller privacy.** Spotr only stores the seller info a buyer actually needs, error reports are scrubbed before they're sent, and listing photos load without sending a referrer to the dealer's site.

## How I use AI

I use AI coding tools (mainly Claude Code) as a way to save time on the tedious parts of a project, not as a replacement for writing and understanding the code myself. I read and check over every line it writes before it gets committed. If I can't explain why a change works, it doesn't go in.

The parts I hand off are the ones that are slow but don't need much judgment. Specifically, things like writing out test cases for logic I've already designed, regenerating visual test baselines, digging through framework docs for what changed between versions (Next 16 renamed middleware to `proxy.ts`, for example), and doing repetitive edits across a lot of files. The decisions about what to build, how it should work, and what tradeoffs to make stay with me.

I also set the project up so the AI has to work inside the same rules I do:

- **[`CLAUDE.md`](CLAUDE.md)** spells out the non-negotiables for anyone working in the repo, human or AI. Things like never presenting an estimate as a price, never adding scraping, keeping schema changes additive, and running the full test suite before calling anything done.
- **Reviewer agents** in [`.claude/agents/`](.claude/agents) give a second opinion on security, architecture, UI and product fit after bigger changes. They're read-only, so they can flag problems but can't change anything. I go through their findings myself and decide which ones to act on.
- **Tests as the backstop.** Lint, type checks, unit tests and screenshot comparisons all run in CI on every pull request, so nothing gets merged just because it looked right.

## Testing

```bash
npm run lint
npx tsc --noEmit
npm test                  # Vitest unit and component tests
npm run test:inventory    # inventory page suite
npm run build && npm run test:e2e:docker   # Playwright end-to-end and visual regression
```

There are over 600 unit and component tests covering scoring, valuation, workspace isolation, invites and roles, buy box matching, follow-ups, auth, CSP and the main pages. The Playwright suite runs real user flows (the landing page preview, the demo, requesting access, inviting and removing a teammate, resetting a password, handing a car to a teammate, losing the connection, opening a dossier, the command palette, feed shortcuts, the theme toggle, sign-in redirects, and a check for CSP violations) and compares screenshots of every page in dark, light and mobile against committed baselines. The landing page also gets tested in Safari's and Firefox's engines, since that's the page most people see first. So does filling in a form or moving a slider before the page has finished loading, because each browser handles that a little differently. It runs in the same Docker image locally and in CI, so the screenshots match pixel for pixel. In Lighthouse the live landing page scores 100 for accessibility, best practices and SEO. Performance is in the 90s on desktop and about 75 on the simulated slow phone, both measured on a machine without a GPU.

## Running locally

You'll need Node 22 or later.

```bash
cp .env.example .env      # then fill in the values below
npm install
npm run dev               # sets up the database, seeds the admin user, starts on :3000
```

The `.env` values that matter:

```env
DATABASE_URL="file:./dev.db"
NEXTAUTH_SECRET="<openssl rand -base64 32>"
NEXTAUTH_URL="http://localhost:3000"
ADMIN_EMAIL="you@example.com"
ADMIN_PASSWORD="<12+ characters, not a common password>"
MARKETCHECK_API_KEY="<optional, needed to pull real listings>"
```

`.env.example` also covers the optional ones, like getting an email when someone requests access.

The seed script won't accept a weak admin password. If you want sample listings in development, run `npm run seed:fixtures`. Those use clearly labeled `SPOTR-FEED-` VINs and never load in production.

To run the production container:

```bash
docker build -t spotr .
docker run -d -p 3000:3000 -v spotr_data:/app/data \
  -e NEXTAUTH_SECRET=... -e NEXTAUTH_URL=http://localhost:3000 \
  -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... -e MARKETCHECK_API_KEY=... \
  spotr
```

On startup the container applies the database schema, seeds the admin user and starts the server. `/api/health` is the health check, and `/api/health/backups` reports whether the daily backup is current (see [docs/backups.md](docs/backups.md)).

## Project structure

```
src/
  app/             pages and API routes (App Router)
    dashboard/     feed, pipeline, inventory, buy box, team, access requests
    demo/          starts a visitor's private demo
    invite/        where an invite link lands
    reset/         where a password reset link lands
    api/           leads, feed actions, follow-ups, Marketcheck pull, similar cars, team, auth
  components/      dashboard, command palette, marketing and shared UI
  lib/             scoring, valuation, workspaces, team, buy box, follow-ups, auth, CSP, motion (mostly pure and unit tested)
  proxy.ts         auth guard and per-request CSP
prisma/            schema, admin seed, password policy
public/photos/     car photos (credits in src/lib/photos.ts)
tests/e2e/         Playwright flows and visual baselines
```

## What's next

The scoring is a transparent formula rather than a trained model, and the seller messaging and vehicle history tabs are placeholders until they have real backends. Setting up a new dealership is also still done by hand. So the next big steps are opening a workspace straight from an access request, and a licensed source with enough sold cars to price the whole feed instead of one car at a time.

## Contributors

Built by [Jayden Mistry](https://github.com/jaydenmistry), with contributions from Shishir Lohar.

## License

Copyright © 2026 Jayden Mistry and contributors. All rights reserved. The code is public so it can be read and evaluated, but it isn't licensed for reuse. See [LICENSE](LICENSE).
