# Showcase Mode: design

**Brainstormed with the owner on 17 Dec 2026.** "Owner" marks what the owner decided. "Claude's call" marks what Claude proposed; those calls are listed again in section 12 for checking. Q1–Q3 (section 11) were answered by the owner on 17 Dec: Claude's suggestions were accepted, and Claude picked the names.

Paths are relative to the repository root.

## 1. Intent and why

Dynasty is about to switch on real payments and remove its mock data before launch (target 22 Feb 2027). The owner also needs to **sell Dynasty to estate agencies**. An empty or half-filled portal can't do that: agencies need to see Dynasty as it will look once it is busy, so they can picture their own agents and listings on it.

**Owner:**
- build a **Showcase** version of Dynasty that keeps some of today's mock data and adds new made-up listings;
- the owner lists those homes by hand, as an agent and as a private seller;
- the agent and private-seller consoles show made-up statistics that demonstrate the full potential of each console;
- Showcase Mode is switched on in the Developer Console;
- **the public never sees any of it**;
- the owner demos it in person, on a laptop or phone. Nothing is sent to prospects to explore alone;
- the showcase has a **showcase agency** with several agents, so the principal's console (`/agency`) can be shown too.

## 2. Goals

1. A private showcase of the whole product: catalogue, listing pages, map, AI search, the agent, principal and private-seller consoles, and the buyer side (saved homes, alerts).
2. Consoles full of believable, current figures: views, impressions, saves, enquiries moving through stages, reply times, viewings, the agency leaderboard.
3. One-tap switching between Buyer, Agent, Principal and Private seller during a demo, with no signing out and in in front of a client.
4. Works the same on a phone (the responsive site).
5. Stays in step with the real product automatically: every change merged to `main` reaches the showcase too.

## 3. Non-goals

- Prospects exploring the showcase on their own, through shared links or logins (owner: the owner demos it).
- A native mobile app. `mobile/` is only a stub, and the native-versus-installable decision is still open in XCORE.
- Removing the mock data from the live site. That is separate pre-launch work. This design only makes sure the showcase does not depend on it.
- Real payments in the showcase. Plans show as paid, and checkout never takes money there.

## 4. Anti-goals (failure even if it "works")

- **A showcase home, agent, figure or enquiry reaching the public site, its search results, sitemap, e-mails or statistics.** Dynasty takes real payments. A made-up listing seen by the public is a trust and consumer-protection problem.
- **The showcase sending a real e-mail, WhatsApp message or SMS** to anyone.
- **The showcase looking like a real agency.** The showcase agency, its agents and its photos must be clearly fictional, never resembling a real South African agency or practitioner.
- **Figures that look fake:** stale dates, round numbers, every listing performing alike, or charts that stop "last month".
- **A second application that drifts away from the real one.** This follows the owner's hard rule in `COLLABORATION.md`.

## 5. Constraints

- The live stack is Next.js 16 on Firebase App Hosting (`dynasty-estates`, us-central1), with Firestore, Auth and Storage.
- `src/lib/firebase.ts` already reads every Firebase setting from `NEXT_PUBLIC_FIREBASE_*`, so the same code can point at another project.
- The consoles (`/agent/*`, `/agency`, `/seller/*`) read figures **directly from Firestore in the browser**: `properties`, `listing_stats`, `inquiries`, `agency_members`, `agent_plans`, `packages`. Showcase figures must therefore be real documents in those collections, in a database the public never reads.
- `/agent/*`, `/seller/*`, `/agency`, `dashboard-ui.tsx` and the listing-insight files are being rebuilt by DESKTOP-1794DH9 (lister console, project A). The showcase must not need changes to those files. It feeds them data instead.
- `docs/HANDOVER.md`: never hard-code test listings or data in the app. This design honours that. Listings are made through the normal wizard or copied by a script, and figures are generated into the showcase database, never written into the code.
- Owner's OK is needed before any rules deploy, live data change or outward-facing step.

## 6. Approaches considered

| | Approach | Trade-off |
| --- | --- | --- |
| A | Showcase data inside the live database, tagged `showcase` | The consoles work as they are, but every public query (14+ today, and every future one) must filter showcase out. One miss after launch leaks fake homes to the public. |
| B | Showcase data in its own collections in the live database | It can't leak by accident, but every data read in the app, including the consoles being rebuilt, needs a "showcase or real" switch. This is the most code to write and maintain. |
| **C** | **A separate private deployment, `showcase.dynastyestates.co.za`, on its own Firebase project** | **Picked by the owner.** It can't leak by construction. Wiping live mock data can't touch it. It runs the same code from `main`. It costs a second Firebase project, a little monthly hosting, and a separate sign-in. |

## 7. Design

### 7.1 The showcase deployment

- **A new Firebase project `dynasty-showcase`** (Blaze), with Auth, Firestore, Storage and Cloud Scheduler. It shares nothing with `dynasty-estates`.
- **A second App Hosting backend** in that project, connected to the same GitHub repository and building `main`, so it follows live automatically. Its settings come from an App Hosting environment file (`apphosting.showcase.yaml`, merged over `apphosting.yaml`), which sets:
  - the `NEXT_PUBLIC_FIREBASE_*` values of `dynasty-showcase`;
  - **`NEXT_PUBLIC_SITE_MODE=showcase`** (unset on live);
  - no Brevo key, and test-mode payment keys only;
  - `minInstances: 1`, so the first page of a demo doesn't wait on a cold start (Claude's call; about a few hundred rand a month, the owner can drop it to 0).
- **Domain:** `showcase.dynastyestates.co.za`, one GoDaddy DNS record (owner step).
- **Rules and indexes:** the same `firestore.rules`, `storage.rules` and `firestore.indexes.json`, deployed to both projects. `scripts/firebase-deploy.mjs` gains a `--project showcase` option. A rules change is deployed to the showcase whenever it is deployed to live.
- **A guard in code:** if `NEXT_PUBLIC_SITE_MODE=showcase` while the project ID is `dynasty-estates`, or the reverse, the server refuses to start and the build fails. Showcase behaviour can never switch on against live data.

### 7.2 A closed site (three locks)

1. **A separate database.** The public site never reads the showcase project.
2. **Sign-in wall.** In showcase mode, every page (the home page included) needs a signed-in account allowed into the showcase (7.4). Anyone else gets a plain "Dynasty Showcase — private" page with a sign-in link and nothing else.
3. **Invisible to search engines.** In showcase mode, `robots.ts` disallows everything, every response carries `X-Robots-Tag: noindex, nofollow`, and the sitemap is empty.

The live site gains nothing visible. At most, the live Developer Console gets one "Open showcase" link (Claude's call).

### 7.3 The Showcase switch (owner: in the Developer Console)

A new Developer Console page, **`/console/showcase`**, that **only exists in showcase mode** (it 404s on live). It holds:
- **Showcase Mode: on / off** (stored in `platform_config/showcase`, server-only).
  - **Off:** only developer accounts can enter the showcase. The persona bar is hidden, and the daily generator pauses.
  - **On:** the showcase cast can be used, the persona bar appears, and the generator runs.
- **The cast:** each persona, with "Sign in as" buttons (the same action as the bar).
- **Activity:** the last generator run, the listings it covers, a "Fill in history now" button for a newly listed home, and a "Re-generate all" button (with a confirmation step).
- **Build:** the showcase's build sha next to live's (`/api/platform/build` on both), so the owner can see the showcase is up to date before a demo.

### 7.4 The cast

Real Auth accounts in `dynasty-showcase`, each with a custom claim `showcase: true`. Only the owner's developer account and these accounts can pass the sign-in wall.

| Persona | What it shows |
| --- | --- |
| **Principal** of the showcase agency | `/agency`: leaderboard and podium, reply times per agent, enquiries per day, Team, Enquiries |
| **Agents** (5, Claude's call: enough for a podium plus a tail) | `/agent/*`: dashboard, listings, enquiries, market, profile, plan shown as paid. One agent is the "demo agent" the bar opens. |
| **Private seller** | The seller portal, `/seller/*`, with a package shown as paid |
| **Buyer** | Saved homes, collections, alerts and the enquiries they made |

- **Names (Q1, picked by Claude at the owner's request).** The agency is **Kestrelvale Properties**. On 17 Dec a web search found no South African agency by that name (only a place, Kestrel Estate in North Riding). Re-check before launch.
  - Principal: **Thandiwe Maseko**
  - Agents: **Ayesha Patel** (the top performer, and the demo agent the bar opens), **Sipho Dlamini**, **Megan van der Merwe**, **Lerato Khumalo**, and **Ruan Botha** (the slow replier, so the reply-time views have something to flag)
  - Private seller: **Pieter Steyn**
  - Buyer: **Zanele Ndlovu**

  The names are deliberately ordinary South African names, so no single real person is suggested. None is linked to a real practitioner.
- **Faces:** generated portraits (not real people) or initials-only avatars. Never stock photos of identifiable real people without a licence (Claude's call).
- **Practitioner records:** `status: "verified"`, with certificate numbers in an obviously fake format such as `SHOWCASE-0001`. The directory never shows the number anyway.

### 7.5 The listings

- **Starting stock:** a script copies today's live example homes (`example: true`) into `dynasty-showcase`, photos included. It reads live and writes only to the showcase. Each copy:
  - drops `example`;
  - is assigned to one of the showcase agents or the private seller;
  - becomes `Published`.
- **New homes:** the owner lists them by hand through the normal listing wizard, signed in as an agent or as the private seller (owner). They go through review as usual. The owner's developer account approves them in `/admin`. Since showcase accounts' plans are set to paid, they go live on approval.
- **How many, and where (Q2, owner accepted the suggestion):** the consoles compare each listing with "similar homes nearby" and show area figures, so each area needs enough homes for that to look real. The target is about **48 listings, about 12 per area**, across four areas:
  - **Pretoria East**
  - **Centurion**
  - **Sandton**
  - **Cape Town Atlantic Seaboard**

  About 44 belong to Kestrelvale's agents and about 4 to the private seller, with a spread of sale and rental, houses, flats and townhouses, and price bands. Today's example homes are the starting stock, and the owner lists the rest by hand.
- Copying the example homes never changes live. Removing them from live before launch is separate work.

### 7.6 The activity generator

Code that lives in the repository and runs only in showcase mode. It writes made-up activity into the showcase database, in exactly the shapes the real app writes, so the consoles need no changes.

- **What it writes per published showcase listing:**
  - `listing_stats` per day: views, impressions, clicks, saves, phone and WhatsApp taps;
  - `inquiries` from made-up buyers, with names and messages, moving through the real stages (new → replied → viewing → offer → won or lost), with reply times;
  - viewings;
  - occasional status moments (under offer, sold or let), so the history has movement.
- **Agency-wide:** each agent's mix is different, so the leaderboard has a real spread. One agent is clearly top, and one has slow replies to show what the reply-time view flags.
- **Believable, not random:**
  - each listing gets a seeded profile (from its ID) for popularity, price band and area;
  - days follow weekday and weekend rhythm;
  - a listing's first weeks are busier;
  - numbers are never round.
  - Re-running produces the same history (seeded), so a demo looks the same twice.
- **The level to show (Q3, owner accepted the suggestion):** "a busy agent at a mature portal": about 1,500–4,000 views a month per listing and 15–40 enquiries a month per agent. It is one setting in `/console/showcase` (for example Modest, Busy, Market leader), so it can be changed later. The default is Busy.
- **Always current:**
  - the showcase's own Cloud Scheduler job runs the generator each night and adds the past day;
  - a newly approved listing gets a back-filled history (its `publishedAt` is moved back 3–8 weeks, Claude's call), so it is never empty in a demo.
  - The normal 13-month `listing_stats` retention keeps the database small.
- **Never real people:** buyer names are made up, e-mail addresses use the reserved `example.com` domain, and phone numbers use fictional ranges. Showcase mode switches off all outgoing mail and messages in `lib/server/mail.ts`, as a second guard after the missing Brevo key.

### 7.7 The persona bar

- A small floating bar, shown only in showcase mode, while Showcase Mode is on and to a signed-in `showcase` or developer account: **Buyer · Agent · Principal · Private seller**, plus **Exit**.
- **Desktop:** a compact pill, top right, below the header. **Phone:** a slim bar at the bottom, above the phone navigation, collapsible to a dot so it stays out of the way while showing a screen (Claude's call).
- **Tapping a persona:**
  - calls `POST /api/showcase/persona`, which exists only in showcase mode and accepts only `showcase` or developer callers;
  - mints a custom token for that persona's account (never for a developer account);
  - the browser signs in with it and lands on that persona's home: the catalogue, `/agent/dashboard`, `/agency` or the seller portal.
- **Exit** signs out.
- The bar is one component in the root layout, outside the files DESKTOP-1794DH9 has claimed.
- **Why not the existing "Developer" pill?** That pill switches the *role* of one account. The showcase needs separate accounts, because the principal's console only works with real members who own their own listings and enquiries. The persona bar follows the same pattern but switches **accounts** instead. The Developer pill stays visible only to the owner's developer account, never to a persona, so it doesn't appear on screen in a demo (Claude's call).

### 7.8 Mobile

The showcase is the same responsive site, so a demo on a phone works as soon as the deployment does. Part of the build is a pass on each persona's main screens at phone width (375 px), using the existing `resize_window` checks, to make sure the bar never covers controls.

### 7.9 Keeping it in step

- The showcase backend builds every merge to `main`, like live.
- **Rules:** deployed to both projects together (7.1).
- **Data shapes:** when a feature adds a new collection or field that the consoles read, the generator may need to learn it. `WORKING_ON.md` gets a standing note: "If you change what a console reads, check `lib/showcase/generator`."
- A generator test runs in CI (`tests/showcase-generator.test.mjs`). It checks that the generated documents match the shapes the console code expects, so drift shows up as a failing test, not a blank chart in front of a client.

## 8. Owner steps

1. Create the Firebase project `dynasty-showcase` on Blaze, and add Claude's machine account as editor.
2. Divan (repo admin): connect the repository to the new App Hosting backend.
3. GoDaddy: add the DNS record for `showcase.dynastyestates.co.za`.
4. Add the showcase domain to the Google Maps key's allowed referrers.
5. ~~Answer Q1–Q3.~~ Done 17 Dec.
6. Create (or let Claude create) the owner's developer account in the showcase project.

## 9. Build order

1. **Deployment and lock:** the project wiring, `NEXT_PUBLIC_SITE_MODE`, the code guard, the sign-in wall, noindex, mail off, `/console/showcase` with the switch. The showcase is reachable, empty and closed.
2. **Cast and listings:** the cast set-up script, paid plans and packages, copying the example homes.
3. **Activity generator:** the profiles, back-fill, the nightly job, the level setting, the CI shape test.
4. **Persona bar and phone pass.**

Each step is its own branch and PR, under the normal `WORKING_ON.md` claim.

## 10. Left to the builder

- The exact `listing_stats` and `inquiries` field shapes, read from the current code at build time (they change with project A).
- How App Hosting environment files are set up for a second backend in another project. Check the current App Hosting documentation.
- Where the sign-in wall sits (Next.js middleware or the root layout).
- The generator's internal structure and how its seeded random numbers work.

## 11. Open questions for the owner

All three were answered on 17 Dec:
- **Q1. Names:** Claude picked them (section 7.4).
- **Q2. Areas and listings:** four areas, about 48 listings (section 7.5).
- **Q3. Activity level:** Busy, adjustable later (section 7.6).

## 12. Claude's calls, for checking

1. A separate Firebase project and backend, rather than a second backend on the live project. This is what makes "can't leak" hold.
2. `minInstances: 1` on the showcase backend.
3. One "Open showcase" link in the live Developer Console. Nothing else on live changes.
4. Five agents in the showcase agency.
5. Generated portraits or initials for faces, never unlicensed photos of real people.
6. Fake certificate numbers in the `SHOWCASE-0001` format.
7. A new listing's history back-filled 3–8 weeks.
8. Seeded generation, so a demo looks the same each time.
9. Persona bar at the top right on desktop, at the bottom on phones and collapsible.
10. Mail off in showcase mode in code, as well as no Brevo key.
11. The live example homes are copied, not moved. Removing them from live is separate.
12. The Developer pill is never shown to a persona.
13. The names in 7.4, and Kestrelvale Properties as the agency.
