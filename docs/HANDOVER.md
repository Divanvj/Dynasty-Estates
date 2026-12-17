# Handover — 17 Dec 2026 (LEADEPC346)

**Showcase Mode: decided, part 1 merged and live** (#77, live `9a6afd3`, on the owner's OK).

The owner wants a private **Showcase** of Dynasty to pitch to estate agencies, demoed in person (tracker decision 19).
- Design: `docs/superpowers/specs/2026-12-17-showcase-design.md`.
- Part 1 plan: `docs/superpowers/plans/2026-12-17-showcase-part1.md`.

The showcase is its own deployment, `showcase.dynastyestates.co.za`, on a separate Firebase project, `dynasty-showcase`. It runs the same code from `main` with `NEXT_PUBLIC_SITE_MODE=showcase`, so no made-up listing or figure can reach the public site.

**What part 1 does:**
- **Live:** unchanged, apart from an "Open showcase" link in the console sidebar. No Firebase rules changed. Checked on live after the merge:
  - home, for-sale, search and agents load;
  - `robots.txt` and the cache headers are as before;
  - `/showcase/closed`, `/api/showcase/gate` and `/api/console/showcase` return 404.
- **In the showcase:** `src/proxy.ts` closes every page behind a signed `dyn_showcase` cookie.
  - Developer accounts always get in. Accounts with the `showcase: true` claim get in only while the switch at `/console/showcase` is on.
  - Pages let through are `Cache-Control: private, no-store`, because App Hosting's CDN ignores the cookie.
  - Robots, the sitemap and mail are off.
  - `next.config.ts` refuses to build if the mode and the Firebase project disagree.
- **For everyone working in the repo:**
  - A route that sets a public `Cache-Control` uses `cacheControlFor()` from `lib/site-mode.ts`.
  - Deploy every rules or index change to both projects (`npm run firebase:deploy:rules -- --project showcase`) once the showcase project exists.
  - `create-dev-account.mjs` now makes the account in the key's own project.

**Next:**
1. **The owner schedules one session:** the showcase set-up walkthrough together with UI refinements and UX optimisation improvements (tracker step 36).
   - The set-up is the 8 steps in `DEPLOYMENT.md` → "The showcase": project on Blaze, `apphosting.showcase.yaml` TODOs, secrets, backend with Environment name `showcase` (Divan approves the GitHub app), GoDaddy record, Maps referrer, rules, and the owner's developer account in the showcase.
   - The UI and UX brief comes in that session.
2. **Showcase parts 2–4** (tracker step 37), each with its own plan once the project exists:
   - the Kestrelvale Properties cast and listings;
   - the activity generator at the "Busy" level;
   - the one-tap persona bar and a phone pass.

**Deferred from part 1's review, for part 2:**
- Cast accounts need user IDs without dots: the pass format splits on ".".
- The gate route reads the switch before the developer check, so a Firestore error is a 500 for developers too.
- The closed page doesn't explain a refusal to a signed-in account (for example, the cast while the switch is off).
- Comments say the guard stops `next start`. App Hosting's standalone server never loads `next.config.ts`, so there it runs at build only, which is enough.
- `mail.ts` reads the mode at runtime rather than through `isShowcase()`.

**Local testing note:** `next dev` allows one server per folder. When another session's server holds this checkout:
- test from a separate `git worktree` with a `node_modules` junction, with `turbopack: { root: "C:/Users/Quintus Coetzee" }` added in that copy only;
- run the e2e tests on spare emulator ports with a temporary `--config`;
- remove the junction with `[System.IO.Directory]::Delete(path, $false)`. Never use `Remove-Item`: Windows PowerShell 5.1 waits at a hidden "remove contents?" prompt.

`listing-demand.e2e` crashes at process exit on Windows after its assertions pass. It does the same on `main` and passes in CI.

---

# Handover — 16 Dec 2026 (DESKTOP-1794DH9)

**Merged and live.** Each change had its checks run locally and passed CI before it merged.
- #54, #55 The owner's UI brief: home hero slideshow, AI Search in the search bar, sign-in photo, show password.
- #56, #57 Lister console design and A1 (the refined Geist look).
- #58 Map: Radius and Draw work on phones.
- #59, #60 A2: listing controls (More menu, pause, withdraw, copy) and one listing score.
- #61, #62 A3 plan and A3a, pay to go live. Its rules are deployed.
- #63 Real agents (2.2):
  - `/agents` and `/agents/<name>` come from verified practitioner records;
  - a message from the directory reaches the agent's enquiries and is e-mailed to them;
  - the made-up agents, the demo session and the fake moderation data are gone.
- #65 Developer test accounts and example homes are left out of the agent directory. Live now says "No agents are listed yet", which is right before launch.
- #64 Listing fields in the Firestore rules (2.7):
  - an allow-list with types and sizes;
  - photos only from the owner's folder;
  - scores and ratings set only by the server;
  - a sold or let listing can't be reopened;
  - limits on property records.
- #67 Local development: every Firestore copy connects to the emulators. Listing pages had 404'd on a local `next start`.
- #68 CI runs the end-to-end tests. `npm test` runs every unit test file; `npm run test:all` runs everything.
- #69 Funnel tracking (2.19):
  - listing cards in search, map and home lists are counted when shown and when opened;
  - the agent dashboard has "How buyers find your homes", showing shown, opened, enquiries and viewings.
- #66 Security headers (1.2, 3.12), merged on the owner's OK (live `7111cf9`):
  - the CSP is enforced, HSTS is on (`max-age=31536000`), the Vercel hosts are gone and `/.well-known/security.txt` is published;
  - checked on live, signed out: home, for-sale, map (tiles load), a listing page (photos, Street View) and the sign-in page (Google's scripts and sign-in frame load). Nothing was blocked.
- #73 Agents can show a phone number (2.2), merged on the owner's OK (live `ca66da7`):
  - a verified agent sets a South African number under "Phone for buyers" on `/agent/profile` and turns it on;
  - their listings and `/agents/<name>` page then show Call, plus WhatsApp for a mobile; each tap counts as a contact;
  - the number lives in `agent_contact/{uid}`, written only by the server; its rules are deployed (378 of 378 rule checks).
- **The 2.7 listing rules are deployed** (16 Dec, from `main` `7111cf9`, on the owner's OK). The rule tests passed 366 of 366 just before. Afterwards the map, search and listing pages still read listings on live.

**For the owner to check, signed in on live:**
1. Google sign-in. The browser pane blocks the pop-up, so it couldn't be tried here. Then look at `/console/errors` for `ContentSecurityPolicy` entries.
2. Edit a listing and save it, to see the new listing rules accept the wizard's writes on live.
3. The agent dashboard's "How buyers find your homes" card.

**Rulings made on the owner's behalf:**
- **No Call or WhatsApp buttons for agents** until an agent chooses to show their number. The certificate record's phone is private.
- **`rating` and `qualityScore` are set by the server only.** New listings sort as 4.8 in the home spotlight until rated.
- **Photo checks stay written by the browser.** Their type and size are limited, and nothing trusts them.
- **Whole-document rule checks cover only fields the wizard always rewrites.** Older fields (createdAt, propertyId, slug) are checked only when they change.
- **The rules budget:** the costliest listing write leaves 100 to 200 expressions to spare. A new listing field needs a re-run of the rule tests.
- **Funnel counting:** each listing counts once per session per visitor, and once per address per 30 minutes. The owner's own cards aren't counted. Counting began 16 Dec.
- **Bots are now checked in the browser (#71).** On live, App Hosting's front end gives the server a user agent of its own, so the server's bot check never fired there. Every bot that called `/api/track` was counted, views included, since the move to App Hosting. Crawlers that run the page (Googlebot, headless browsers) now send nothing. Bots that post to `/api/track` directly are still counted on live; the repeat limit per address still applies to them. Locally and in tests, the server check works as before.

**Local development:** a `npm run dev:emulators` server started before #67 shows a 500 (`connected.has is not a function`) once it reloads the new `src/lib/firebase.ts`. Restart it.

**Follow-ups:**
- Developer test accounts off the live project (2.1, owner's OK). One has a verified agent record.
- Dependabot alerts and security updates (3.12, Divan).
- Payments: the gateway starts in the last week of December (owner).
- Find out what user agent App Hosting passes on (a sample in `/console/issues` shows it), and whether the original reaches the server in another header. Then the server can turn away bots that post directly.

---

# Handover — 15 Dec 2026 (LEADEPC346, moving to a new device and account)

**All work is on `main` and live.** Nothing from LEADEPC346 is left unpushed, and no branch or claim is open.

**Merged 15 Dec**, all tested and all ticked off in the tracker:
- #46 Console 4d: integrity Fix buttons; Resend for failed e-mails (`mail_retry`, 14 days).
- #47 Listing insights (2.22): buyer demand, week on week, reply times, review status.
- #48 `npm run dev:emulators`: local development on the emulators, see `docs/LOCAL-DEV.md`.
- #49 "Listed N days ago" on the listing page (2.25).
- #50 Accessibility fixes (2.26).
- #51 AI search design (`docs/superpowers/specs/2026-12-09-ai-search-design.md`): **the owner's decisions in its section 9 come before any code.**
- #52 Threat model 2.0 (`docs/THREAT_MODEL_SECURITY.md`), with new tracker item 3.12 (HSTS, CSP clean-up, security.txt, Dependabot).
- The server-side end-to-end tests are now in the repo: `npm run test:e2e` (`tests/e2e/`, on the emulators).

**Next, in order:**
1. The owner's UI/UX brief, then the hero refresh (steps 21–22).
2. Enforce the CSP, adding HSTS and removing the Vercel hosts (1.2, 3.12). This was due 11 Dec.
3. AI search, once the owner has decided.
4. The POPIA shortlist (needs the owner's full name).
5. The rest of 2.25 ("Report this listing", 60-day pause: owner's say).
6. Developer test accounts off live (owner's OK).

**What is not in git and must be set up on the new device**, never committed (the repo is public):
- `.env.local`: copy it from the old device or the owner. `.env.example` lists every key.
- Key JSONs and `TEST_ACCOUNTS.md`: each machine creates its own developer login (see `CLAUDE.md`). Day-to-day work needs neither: use `npm run dev:emulators`.
- `.firebaserc` (alias `dynasty` → `dynasty-estates`), and the preview launch configs `dynasty-dev` / `dynasty-emulators` in the parent folder's `.claude/launch.json`: optional.
- The new machine name goes in `WORKING_ON.md` claims and branch prefixes, in place of LEADEPC346.
- The go-live tracker is a Claude artifact shared to the old account (slug `413a95a0-60ae-4c67-9838-31b29791f7c5`). Share it with the new account, or it can't be read or updated.

---

# Handover — 7 Dec 2026 (LEADEPC346)

Read this first, then `COLLABORATION.md`, `WORKING_ON.md` and the go-live tracker (the Claude
artifact "Dynasty Estates Go-Live Tracker": its **Next session** list, steps 21 onwards, is the
agreed order of work). The 20 Nov handover is kept at the end for reference only; where they
disagree, this one is right.

## Where things stand

- **Live:** https://dynastyestates.co.za on **Firebase App Hosting** (backend `dynasty-estates`,
  us-central1). A merge to `main` is live in about 4 minutes; check
  `GET /api/platform/build` for the commit. Vercel only redirects `dynasty-estates.vercel.app`
  and is to be deleted (step 29). Last live build at writing: `d04b20e` (#40).
- **Firestore rules:** live = `main` (deployed 7 Dec from `4a6866d`, 265/265 rule checks).
  Deploy with `npm run firebase:deploy:rules` (owner's OK first). The CLI asked for
  `firebase login --reauth` on 7 Dec; the deploy still went through.
- **Nightly jobs:** Cloud Scheduler `dynasty-nightly` → `/api/cron/nightly` (00:00 UTC). The jobs live
  in `src/lib/server/nightly.ts`. Each step's result is kept in `platform_config/nightly`, and a failed
  step raises an issue in the Resolution Center. "Run now" is in /console/maintenance.
- **GitHub Actions had a major outage on 7 Dec (evening):** CI did not start for #40, so lint,
  typecheck, all unit suites and `next build` were run locally before merging. If a PR shows no
  "Lint, Typecheck & Automated Domain Tests" check, look at githubstatus.com before suspecting the workflow.

## Shipped 5–7 Dec

| PR | What |
| --- | --- |
| #31 | Console part 2: Users with password reset, Enquiries & forms, Event log timeline |
| #32 | Console part 3: Resolution Center (`issues`), Maintenance (switches, tools, roll-back, nightly run-now), two-step sign-in (`/console/security`, `/auth/two-step`, "require two-step" switch, `scripts/two-step-off.mjs`) |
| #33 | Private seller / landlord on owner-listed homes (2.21); complete `.env.example` (3.1); LSSA 2026 conveyancing and 1 April 2026 Deeds Office fees (2.3) |
| #34 | A local dev server no longer writes errors or page speeds to the live project (`TELEMETRY_IN_DEV=1` to override) |
| #35 | Pricing: no VAT labels (not VAT-registered, `VAT_REGISTERED = false`); free **Discovery** plan (3 listings); Starter R99 for 5 listings |
| #36 | Plan limits (2.15): `lib/agent-plans.ts`, `agent_plans/{uid}`, checked when a listing is approved; `/admin/agents` sets plans; agent dashboard shows "x of y live"; rules: verified agents may start listings |
| #37 | Console 4a: **Enquiries** you can manage (stages, replies, owner reminders, plan activation, agent decisions, team notes; personal details on request, recorded) |
| #38 | Console 4b-1: Users drawer (activity, rename, confirm e-mail, plan), **Invite staff** |
| #39 | Console 4b-2: **Delete account** (decision 15) |
| #40 | Console 4c: **Listings** (review, take out of search, archive, restore, example, delete; 30-day stats) |

Details of every console part: `docs/console/PLAN.md`.

## Owner decisions, 7 Dec 2026

| # | Decision |
| --- | --- |
| Merge & deploy | Approved for #32–#40 (done) |
| CSP | Enforce on or after 11 Dec if there are no violation reports |
| Vercel | Delete the project now (Divan's login code) |
| Two-step | Optional for now: requiring it would lock out developers without an app. Each sets up their own first |
| Moderators | The owner and Divan, as developers (Use the site as Admin / console Listings) |
| Roll-back | Grant "Firebase App Hosting Admin" to the backend's service account (owner, in Google Cloud IAM) |
| `main` | Pull request + passing CI, **no** required review (Divan sets it) |
| D4 staging | Firebase emulators only, no second project |
| Examples | Remove at 10 real listings or the launch gate, whichever is first |
| Dev errors | Stay local (done, #34) |
| E-mail | info@ for now; enquiries@ later, for form automations and listing submissions |
| D5 POPIA | Claude prepares a shortlist of reviewers and a brief; the owner is the Information Officer |
| D15 deleting | Withdraw live listings, delete personal details, keep only what the law requires (built, #39) |
| D11 prices | Keep published prices + free Discovery tier; Starter R99 for 5 listings |
| D12 VAT | Not registered (no turnover yet); register as turnover nears R1 million |
| D13 showcase | No single pilot area: show the whole platform (agent console and private lister's dashboard separately, all tools, automations, statistics and the roadmap) |
| Payments | Ozow if it confirms card payments this week, otherwise Paystack |
| D9 AI search | **Build real AI search before go-live; very high priority** |
| D10 mobile | Native iPhone and Android apps; Android build once the web versions are signed off |
| Console | Developers may see enquiry messages and contact details, hidden until "Show", each view recorded |

## Next (tracker "Next session", steps 21–30)

1. Owner: brief and images for the UI/UX upgrades (step 21).
2. Hero refresh with the new images (step 22).
   - Desktop ≥ 2560 × 1440 and a phone crop 1080 × 1920, WebP.
   - The scroll camera move (36 frames per size in `public/hero/frames/`) was rendered from the current scene: it goes, or becomes a gentle zoom.
   - The hero headline styles (`globals.css` `.hh-*`) are still claimed by ALET-ELIZE since 20 Nov with nothing on its branch: release the claim first.
3. Enforce the CSP on or after 11 Dec (1.2).
4. "Delete my account" for people themselves, reusing `deleteAccount` (2.5).
5. Console 4d: one-click integrity fixes, resend failed e-mails.
6. AI search: a short design for the owner, then build (4.3).
7. POPIA shortlist and brief (2.4). Needs the owner's full name for the Information Officer.
8. Local development on the emulators, then test accounts off live (2.1, 2.16).

Also open: 2.7 (listing schema in the rules), 2.19 (funnel tracking), 2.2 (invented agents and demo code), 2.13 (tests).

**Owner and Divan:**
- IAM role for roll-back.
- `firebase login --reauth`.
- Google Search Console.
- Branch protection (Divan).
- Delete Vercel (Divan).
- Ozow's answer on card payments.

## How to test without a password

- **Signed-in browser tests:**
  1. `.superpowers/sdd/2026-12-04-console-part1/custom-token.mjs` (git-ignored) mints a custom token for this machine's developer account.
  2. Serve it once from `public/__ct.json`.
  3. Sign in through the gstatic firebase-auth 12.18.0 [DEFAULT] app.
  4. Delete the file straight away, and run the script's `revoke` afterwards.

  Two limits:
  - A custom-token session can't set up two-step (`auth/unsupported-first-factor`).
  - The safety check refuses switching the test account to Admin, so `/admin` screens are checked by a person.
- **Server code end to end on the emulators** (used for account deletion and Listings): see `.superpowers/sdd/2026-12-07-part4b2/`.
  - `loader.mjs` maps `@/`, `server-only` and `next/server`.
  - Run it with:
    `npx firebase-tools@15.37.0 emulators:exec --only auth,firestore --project demo-dynasty-rules "node --no-warnings --experimental-transform-types --import ./<dir>/register.mjs ./<dir>/<test>.mjs"`.
  - Nothing touches the live project.
- **Unit and rule tests:** the unit suites in `tests/` run in CI; `npm run test:rules` needs Java 21.

## Suggestions: what agents and private sellers would value knowing about their listings

Most of the data for these is already collected. The ones marked **now** need no new tracking.

1. **"Buyers looking for a home like yours"** (now).
   - **Shows:** how many saved searches match the listing (`saved_searches` + `matchesCriteria`), and how many people saved it. It's the clearest sign of demand, it reassures private sellers, and it gives agents a figure for the seller. Counts only, never who.
2. **Listing health checklist with next steps** (now).
   - **Checks:** photo count and any photo-check warnings, floor plan, tour link, description length, and the living-cost fields buyers filter on (levies, rates, backup power, water, fibre, security: 3.10).
   - **Shows:** each gap as one action ("Add the monthly levy"). Start with a checklist, not invented percentages.
3. **Price position and what a change would do** (now).
   - **Shows:** the asking price against the median of similar live listings (suburb, type, price band, price per m² where floor size is given), and days on the market against them.
   - **"A 5% drop would alert 12 people":** the price-drop job already knows who watches the home and whose searches match.
   - Show the comparison only when there are enough similar homes (say 5); otherwise say so.
4. **Week-on-week performance with context** (now; benchmarks later).
   - **Shows:** views, saves and contact clicks against last week (the Monday report already has these), later against similar homes ("30% fewer views than similar homes this week").
5. **Enquiry pipeline and response time** (now).
   - **Shows:** first-reply time, enquiries waiting more than a day, and conversion through the stages (new → contacted → viewing → offer → won). Buyers who hear back within a day view far more often, so make it visible and nudge.
6. **Package and plan clock** (now).
   - **Private sellers:** days left on their package, with a reminder 7 days before it ends and a one-click extension.
   - **Agents:** "x of y live listings" (built in #36) with an upgrade prompt when full.
7. **Review status in plain words** (now).
   - **Shows:** where the listing is in review, the moderator's note and what to fix. The note is already stored (`moderationFeedback`).
8. **The search funnel and where viewers come from** (new tracking, 2.19).
   - **Shows:** impressions in search → opens → saves → enquiries, and the source: search, map, AI search, or links shared on WhatsApp.
9. **Best times for a show day** (new tracking: views by weekday and hour).
   - **Shows:** suggested on-show slots from when people actually look.
10. **For agents:**
    - a portfolio view that flags listings that underperform;
    - mandate end dates per listing, with reminders;
    - the printable report e-mailed to the seller weekly, automatically;
    - certificate expiry countdown (built);
    - for agency principals, a team view.
11. **For private sellers:**
    - a guide from offer to transfer, using the existing transfer duty and conveyancing calculators;
    - a documents checklist: FICA, electrical, beetle, gas and electric-fence compliance certificates, levy clearance;
    - viewing safety tips;
    - recording the sale (built).
12. **Instant lead alerts on WhatsApp or SMS** (4.10): the quickest reply usually wins the buyer.

Keep the honesty rule: a figure appears only when it is real, and "not enough data yet" is a
valid answer.

---

## Earlier handover — build lane (written 20 Nov 2026, DESKTOP-1R37EBU), kept for reference

**Taken over 20 Nov 2026 by ALET-ELIZE, which now runs the build lane.** S1-8 is
done and merged; the next item is S1-9. The sections below are kept because the
routine, the XCORE ids and the live-state notes are the reference for this lane —
they are not a to-do list any more. The plan is `docs/TO-DO.md`.

For the agent on the owner's other device, picking up the **build lane** exactly
where it stopped. Read this, then `docs/TO-DO.md` (the plan) and `COLLABORATION.md`.

### Where it stopped

- ~~**Next item: S1-8 — set "Under offer" from the agent and seller portals, and back to live.**~~
  Done 20 Nov on ALET-ELIZE (`ALET-ELIZE/under-offer`): `PUT /api/listings/[id]/status`,
  `lib/listing-status.ts`, `components/listing-market-status.tsx`, and the public
  "Under offer" pill and card badge. No rules change — see the note in `WORKING_ON.md`.
- Sprint 1 done so far: S1-1 … S1-8 (see `docs/TO-DO.md`, each has a *Done* note).
  Left: S1-9 (FFC expiry reminders), S1-10 (price-drop alerts),
  S1-11 (stop alerts per saved search), S1-12 (fix `npm run firebase:*` scripts).
- Working tree on `main` was clean and pushed. `WORKING_ON.md` has no open claims.
- The UI agent works in its own worktree (`DESKTOP-1R37EBU/mobile-placement`,
  folder `dynasty-wt-placement` on this PC) with an uncommitted mobile "placement"
  pass over search, map, area pages, compare and card photos. Don't touch those files
  without checking `WORKING_ON.md`.

### Open owner decisions (don't build these without an answer)

D2 payments · D3 market data · D4 paid e-mail + domain · D5 support inbox ·
D6 photography/logo · **D7** may any agent edit/delete other agents' listings
(rule tests report it as a known gap) · **D8** guest enquiries without an account.
Owner steps O1–O5 are still open (O1 = partner adds the Brevo DNS records; until then
site e-mail may land in spam).

### How the work is done (the owner expects all of this)

1. `git pull`, claim the item in `WORKING_ON.md` and push the claim **before** coding.
2. Branch `<machine>/<task>`; small diffs; release the claim and leave a
   "Recently merged" note when merged to `main` the same day (push to main = live on Vercel).
3. Checks before merging: `npx tsc --noEmit`, `npx eslint <files>`,
   `node tests/return-path.test.mjs`, and **`npm run test:rules`** (Firestore emulator,
   needs Java 21; ~2 min; 134 checks) whenever `firestore.rules` or data writes change.
   CI runs all of these.
4. Verify by doing: drive the feature in the browser on `localhost:3000` with your
   machine's **developer account** (see `CLAUDE.md`; never paste a password anywhere),
   then read the saved data back with the Admin SDK. Clean up any test data you create.
5. After each piece: tick `docs/TO-DO.md`, add a line to
   `docs/ux-audit/08-removed-and-replaced.md`, and update **XCORE** (below).
6. Never hard-code test listings/data in the app. Test data lives only in Firestore,
   written by scripts kept **outside** the repo. Don't change `/console` (except e-mail
   additions the owner allowed). Ask before deleting live data, deploying rules,
   or anything outward-facing.

### XCORE (the owner's project tracker)

https://xcore-777.web.app — the owner signs in; never type their password.
- **Dynasty Estates Website** `/project?id=60CgLP5qR6ZVbyR2gjmF`: Sprint 1/2/3, Owner
  Steps & Decisions, Later. Tick a task when it ships (status select → done).
  At handover: 57 % (46/85). S1-8 is "todo".
- **Dynasty Estates Mobile App** `/project?id=eOhaTOaAk42qX6nB7Ihj`: all phone work
  (done phases, the UI agent's placement pass, U1–U7) and the native-vs-installable
  decision. At handover: 60 % (15/26). U1–U7 live **only** here now.
- Scripting tips: a phase's "Quick add" needs the native input setter + clicking the
  row's **Add** button (a synthetic Enter is ignored); collapsed phases need
  "Expand tasks for …" first; titles rename on click; "+ Phase" has a project select —
  check it before saving.

### Live state worth knowing

- **Firestore rules** deployed to live 19 Nov 14:53 UTC; live = `main`. To deploy (owner's OK first):
  `npm run firebase:deploy:rules` (also `:indexes`, `:storage`; `-- --dry-run` checks only). Fixed in S1-12:
  it copies the file from `origin/main` into a temporary folder with a one-section `firebase.json`,
  refuses if your copy differs from main, and runs `npm run test:rules` first.
- **Catalogue**: the 20 built-in sample homes are gone. Live has 6 labelled example
  homes (`properties/claude-example-1..6`, `example: true`, 3 Unsplash photos each,
  owned by the TEST agency principal = the DESKTOP-1R37EBU dev account) and the TEST
  listings from Phase B (`claude-test-pb-*`). Remove both at launch (L7, owner OK).
  Kept on purpose: 4 old test rental applications from the disabled demo buyer.
- **E-mail** (Brevo, key only in Vercel): kinds enquiry, agency_invite, ops_alert,
  weekly_report, saved_search, verify_email, test — all logged in `mail_log`
  (`/console/email`). Local sends are "skipped" (no key locally).
- **Nightly cron** (`/api/cron/nightly`, 00:00 UTC): health, integrity scan, stats
  retention, file clean-up, saved-search alerts, verification reminders, Monday reports.
- Server-only collections (Admin SDK via API routes, no client rules): saved_searches,
  email_prefs, sales, mail_log, platform_config, email_verification, compliance_reminders,
  price_watch.
- Catalogue pages (home, /for-sale, /to-rent, /agents/[slug], sitemap) rebuild every
  5 minutes (`export const revalidate = 300`).

### For S1-8 specifically (a head start, not yet checked in code)

- Status values live in `src/lib/types/domain.ts`; "Under offer" is already a public
  status in `firestore.rules` (`publicStatuses()`), so the catalogue shows it.
- Owners (non-practitioners) may only set Draft/Submitted/Paused/Archived under the
  rules, so a private seller moving a live listing to "Under offer" needs either a rule
  change (add a test in `tests/firestore-rules.test.mjs`) or a server route like
  `/api/listings/[id]/sale` (recorded sales, `lib/server/sales.ts`) — that route and
  `components/listing-sale.tsx` (Mark as sold panel) are the closest pattern.
- Check what the listing page, cards and search show for "Under offer", and that
  "back to live" returns it to Published.
