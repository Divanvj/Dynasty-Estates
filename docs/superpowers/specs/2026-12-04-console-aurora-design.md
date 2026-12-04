# Developer console overhaul ("Aurora Glass") — design

Agreed with the owner on 4 Dec 2026. Mockup chosen: direction **A · Aurora Glass**
(`.superpowers/brainstorm/649-1796415050/content/console-directions.html`, git-ignored; the
look is described in full below so this document stands on its own).

## Intent

The developer console (`/console`) is where the owner and the developers run the platform. The
owner wants it rebuilt as a **super-premium, high-quality** product, and wants it to answer
**"is the site healthy?" first**, then show who is using it and whether enquiries are being
answered. Today's console works and reads only live data, but looks like a generic
"block-style" dashboard in the template font (Geist).

## Goals

1. The **Aurora Glass** look across every console page (below).
2. A **health-first dashboard**: one health strip, then health panels, then People &
   Enquiries, then listings and views.
3. A reorganised console with these sections (owner, 4 Dec): **Users**, **Enquiries & Forms**,
   **Event log**, **Maintenance**, **Resolution Center**, **Finance** (shell only), plus the
   existing Go-live, Deploys, Firebase, Data integrity, E-mail.
4. Absorb three changes the platform already needs:
   - Deploys shows **App Hosting** rollouts (Vercel is retired);
   - **two-step sign-in** (TOTP): an enrolment screen, then required for the console and admin
     routes (tracker 1.4);
   - the console is for **developer accounts only**, not admins (tracker 3.9).
5. Two new real data sources: **uptime** (with an e-mail alert when the site is down, closing
   tracker 2.11's uptime part) and **Firestore usage**.

## Non-goals

- Restyling the public site. Aurora Glass is console-only; `PRODUCT.md`'s calm public brand
  stays.
- A search box (not needed for site health; can come later as its own feature).
- Finance figures before online payments exist (owner chose to wait, 4 Dec).
- A light theme. The console stays dark.

## Anti-goals (would make this a failure even if it "works")

- **Any invented number.** Every figure comes from a real source; a source that is not
  connected says so and what connecting it needs. Sample data never ships.
- **Showing people's private content.** The console shows counts, stages, timings and which
  listing or agent something belongs to — never a buyer's message text, phone number or e-mail
  address (those stay with the listing's agent/owner and with admins in `/admin`; POPIA).
- Glow and motion that hurt readability or speed: body text keeps ≥ 4.5:1 contrast on every
  panel, all motion stops under `prefers-reduced-motion`, and pages stay responsive (no
  `filter: blur()` animation loops; see TEST_LOG.md on what is expensive).
- Locking the owner out: two-step sign-in is enforced only after the owner's own account has
  enrolled, and there is a documented way back in.

## Constraints

- Next.js 16 / React 19 / Tailwind 4 in this repo. **Read `node_modules/next/dist/docs/`
  before writing code** (AGENTS.md: this Next.js has breaking changes).
- Console data stays server-side: `/api/console/*` routes, `consoleRoute()` in
  `src/lib/server/console-auth.ts`, `firebase-admin` (on App Hosting: the backend's own service
  account). No Firestore rule grants a developer anything; new collections are server-only.
- **No new npm dependencies.** Charts are hand-made SVG (as `src/components/charts/*` already
  are). Fonts via `next/font/google`, loaded in the console layout only.
- Every write the console makes is recorded in `console_events` (existing rule).
- Two machines work on this repo: claim in `WORKING_ON.md`, `<machine>/<task>` branches, PRs.

## Approaches (chosen: 1)

1. **Component kit first, then rebuild each page in place** — chosen. One console throughout,
   exact mockup look, no new packages, each part goes live when done. Costs more hand-made
   chart code.
2. Chart/component library (Tremor or Recharts + shadcn) — faster standard charts, but a
   generic look against the bespoke brief, a bigger bundle and more packages. Rejected.
3. New console beside the old (`/console-next`), then swap — nothing reaches the owner until
   the end, two consoles drift, more merge friction. Rejected.

## The look: Aurora Glass

- **Canvas:** `#070a18` with three soft radial glows — teal `#16c7b4` top-left, violet
  `#8a5cff` top-right, rose `#ff5f8f` bottom — and one slowly drifting blue glow
  (`transform` only, paused under reduced motion).
- **Brand gradient:** `120deg, #16c7b4 → #4f8bff 45% → #8a5cff 75% → #ff5f8f`. Used for the
  active nav marker, primary buttons, gauge/line strokes and the logo mark.
- **Glass panel:** background `linear-gradient(160deg, rgba(255,255,255,.075),
  rgba(255,255,255,.025))`, `backdrop-filter: blur(22px) saturate(140%)`, radius 22px, a
  **1px gradient stroke** (teal → violet → rose, masked border) at 55% opacity. On hover: lift
  2px, stroke to 100%, outer glow `0 0 38px -6px rgba(110,110,255,.45)`.
- **Type:** headings and big figures **Sora** (300–600); UI and body **Plus Jakarta Sans**
  (400–700); commit SHAs, IDs and code **JetBrains Mono**. Figures use tabular numerals.
- **Text colours:** primary `#eef1fb`, secondary `#c3c9da`, muted `#8b93ab`, faint `#5d667f`
  (faint only for labels ≥ 11px uppercase, never body text).
- **Status colours:** good `#45e3a7`, warning `#ffc46b`, bad `#ff7a8a`; status is never shown
  by colour alone (icon or word too).
- **Motion:** gauges fill and lines draw on first view (~1.8s ease-out); bars grow in sequence;
  the live dot pulses; panels fade up on load. All off under reduced motion.
- **Shell:** left sidebar (236px) with grouped navigation and counts; account card at the
  bottom showing role and two-step status; top bar with greeting, date/time in SAST, a "Live ·
  App Hosting · <sha>" pill, and the notification bell. Below 1024px the sidebar becomes a
  drawer.

## Navigation

| Group | Page | Route | What it is |
| --- | --- | --- | --- |
| Overview | Dashboard | `/console` | Health strip → health panels → People & Enquiries → Listings & views |
| Overview | Go-live | `/console/go-live` | Existing checklist, restyled; drives the "go-live ready" gauge |
| People | Users | `/console/users` | Metric cards; accounts by role; controls; password reset; two-step status |
| People | Enquiries & Forms | `/console/forms` (new) | Every form type in one place: counts, stages, reply times, "needs a reply" |
| Health | Speed | `/console/performance` | Existing web-vitals page, restyled |
| Health | Event log | `/console/events` | Every source on one filterable timeline |
| Operations | Resolution Center | `/console/issues` (new) | One issue list (below); the Errors page folds in here |
| Operations | Maintenance | `/console/maintenance` (new) | Site switches + Tools + rollouts/rollback + nightly job; old routes redirect here |
| Operations | E-mail | `/console/email` | Existing, restyled |
| Platform | Deploys | `/console/deploys` | App Hosting builds and rollouts, GitHub `main`, CI, `WORKING_ON` claims |
| Platform | Firebase | `/console/firebase` | Rules/indexes vs `main`, backups state, Firestore usage, auth settings |
| Platform | Data integrity | `/console/integrity` | Existing scans; findings also become issues |
| Finance | Overview, Revenue, Subscriptions, Payouts, Invoices | `/console/finance/*` (new) | Shell only: each shows "Not connected — arrives with online payments (Ozow/Paystack)" |
| Account | Two-step sign-in | `/console/security` (new) | Enrol / see status of TOTP |

Old routes (`/console/errors`, `/console/flags`, `/console/tools`) redirect to their new homes.

## Dashboard, top to bottom

1. **Top bar** (shell).
2. **Health strip** — one line: green "All systems normal" or the specific problems, from: site
   up/down (uptime check), last rollout state, last nightly run (`platform_config/nightly`),
   live rules = `main`, backups running (last backup time). Each item links to its page.
3. **Health panels:** uptime gauge (7-day %), errors (24h new vs resolved, latest three),
   speed (p75 LCP/INP/CLS for the top pages from `web_vitals`), deploys (latest rollouts with
   SHA and CI), Firebase (rules/indexes match, last backup, Firestore reads/writes today).
4. **People & Enquiries** (merged, owner 4 Dec): accounts total and new sign-ups (30-day
   chart), confirmed e-mail %, split by role, agents waiting for certificate verification;
   enquiries + applications this week vs last, count per stage, average time to first reply,
   and **enquiries still "new" after 24h** flagged.
5. **Listings & views:** live listings (real vs example), listing views 30 days vs previous
   period (`listing_stats`), enquiries per day (14 days).

The **notification bell** shows the same "needs attention" items as the health strip plus
open issues assigned to the signed-in developer.

## Pages in detail (new behaviour only)

**Users.** Groups: Buyer (`buyer`), Private Lister (`seller`), Agent (`agent`), Staff
(`admin` and `moderator`), Developer (`developer` claim). Existing actions stay (change role,
sign out everywhere, disable). New: **Send password reset** — server route creates a Firebase
reset link and e-mails it through the existing mail module (new mail kind
`password_reset`), recorded in `console_events`; never shows the link or a password in the
console. New columns: two-step enrolled (yes/no), e-mail confirmed, last sign-in, sign-in
method.

**Enquiries & Forms.** Sources: `inquiries`, `applications`, `support_requests`,
`practitioners` (agent applications), package requests (`support_requests` of that type).
Per type: total, this week vs last, by stage, average time to first reply where it applies,
oldest unanswered. Lists show date, type, listing/agent, stage, age — **no message text or
contact details**. "Needs a reply" = still `new` after 24h.

**Event log.** One timeline merging today's sources (auth sign-ups, listings, enquiries,
applications, support, `audit_logs`, `console_events`, `app_errors`, GitHub commits) plus
rollouts and nightly runs. Filters: faults & errors, people, enquiries & forms, deploys &
maintenance, security. Paged, newest first.

**Resolution Center.** New server-only collection `issues/{id}`:
`{ source: "error" | "job" | "integrity" | "support" | "manual", sourceRef, title, severity:
"low" | "medium" | "high", status: "open" | "investigating" | "resolved" | "wont_fix",
assignee: uid | null, createdAt, updatedAt, history: [{ at, by, change }] }`.
Created automatically, once per source item (deduplicated on `source + sourceRef`): a new
error group, a failed nightly step, an integrity finding, a new support request. Developers
can open manual issues, assign, change status and add notes; every change goes to `history`
and `console_events`. Resolving an error-sourced issue also resolves its error group (the
existing resolve action). The old Errors page's grouping and test-error tool live here.

**Maintenance.** Site switches and maintenance banner (today's `/console/flags`), tools
(today's `/console/tools`), App Hosting: list recent builds/rollouts and **roll back** to a
chosen earlier build (developer only, confirm dialog, recorded), nightly job: last result per
step and a "run now" button (confirm dialog; warns that it sends that night's alert e-mails).

**Deploys.** App Hosting builds and rollouts (App Hosting API), GitHub `main` head and CI,
behind-by count, `WORKING_ON.md` claims. The Vercel panel is removed.

**Firebase.** Adds backups (PITR on, last daily/weekly backup times) and Firestore usage
(reads/writes/deletes today and 7 days, Cloud Monitoring).

**Finance.** Five sub-pages in the navigation, each an Aurora panel stating what it will show
and "Not connected — arrives with online payments (Ozow or Paystack, tracker 4.7)". No figures.
"Payouts" is a placeholder whose meaning is defined when payments are designed.

**Two-step sign-in.** `/console/security` enrols an authenticator app (Firebase TOTP:
QR code, confirm a code) and shows status. Enforcement: `consoleRoute()` and the admin API
check (`admin-auth.ts`) require the ID token's second-factor marker
(`firebase.sign_in_second_factor`) **only when the site switch `requireTwoStep` is on**. The
switch can be turned on only by an account that has itself enrolled; `scripts/` gains a
recovery script that turns it off with the service-account key.

**Developers only.** `CONSOLE_ROLES` becomes `["developer"]`; admins and moderators use
`/admin`. The developer-only API routes keep their existing checks.

## New infrastructure

- **Uptime:** a Cloud Monitoring uptime check on `https://dynastyestates.co.za/` (HTTPS, every
  5 minutes, 3+ regions) and an alert policy that e-mails `info@dynastyestates.co.za` when it
  fails for 5 minutes. The console reads the 7-day pass ratio through the Monitoring API.
- **IAM:** the App Hosting backend's service account
  (`firebase-app-hosting-compute@dynasty-estates.iam.gserviceaccount.com`) gets **Monitoring
  Viewer** (uptime and Firestore usage) and **Firebase App Hosting Viewer** (builds/rollouts).
  Rollback needs **Firebase App Hosting Admin** on that account; granted with the Maintenance
  phase.

## Delivery order (each part has its own plan and PRs; each goes live when done)

1. **Shell, kit, dashboard.** Aurora tokens and fonts, kit components (Glass, StatusStrip,
   Gauge, AreaChart, BarChart, Sparkline, MetricCard, DataTable, Tabs, Drawer nav,
   NotConnected), new navigation, dashboard, uptime + IAM, every existing page restyled on the
   kit, developers-only, Deploys on App Hosting.
2. **People:** Users (groups, password reset, new columns), Enquiries & Forms, Event log.
3. **Operations:** Resolution Center (+ `issues` and auto-creation), Maintenance (+ rollback,
   run-now), two-step enrolment and enforcement switch.
4. **Finance shell.**

## Testing

- Pure helpers (formatting, gauge maths, health-strip state, issue deduplication, form-stage
  counts) in `tests/*.test.mjs`, run in CI.
- `npm run test:rules` unchanged (no rule changes; `issues` is server-only).
- In the browser, signed in as a developer: every page, phone width (375px) and desktop, the
  console's browser log clean, reduced motion on and off, and a contrast check on panels.
- After each part ships: the live console on `https://dynastyestates.co.za/console`.

## Calls made while writing this (Claude's, for the owner to check)

- **Go-live gauge** = the share of go-live checks in the "ok" state (`getGoLiveChecks()`), not
  a hand-set number.
- **Uptime before 7 days of data**: the gauge shows the ratio so far and says "collecting since
  <date>"; never a made-up 100%.
- **Password reset** only for accounts that sign in with e-mail and password; Google and phone
  accounts show why it does not apply.
- **Navigation grows with the work**: a section appears when its part ships (no empty
  placeholders), except Finance, whose "not connected" shell is the deliverable. Until part 3,
  Errors, Site switches and Tools keep their pages, restyled.
- **Bell** in part 1 shows the health-strip items; assigned issues join it in part 3.
- **Uptime alerts go to `info@dynastyestates.co.za`**, the address the owner confirmed today.

## Left to the builder

Exact spacing, chart internals and animation timings within the look above; component API
shapes; how routes paginate; copy on empty states (plain words, sentence case, no jargon).
