# Lister console upgrade (project A): design

**Brainstormed with the owner on 15 Dec 2026.** "Owner" marks what the owner decided. "Claude's call" marks what Claude proposed and the owner accepted without changing it; those calls are listed again in section 12 for checking.

Paths in this document are relative to the repository root.

## 1. Intent and why

Listers are the people who pay for Dynasty:
- agents, on a monthly plan;
- private sellers and landlords, who pay per listing.

Most agents already pay for Property24 and Private Property. Their consoles are the screens these listers judge Dynasty by.

**Owner:**
- give listers a reason to switch, with features they already know from the big portals plus features no South African portal offers;
- make the consoles highly professional, with a high-quality look, very easy to use, with premium spacing and placement, and refined fonts and gradients;
- today the console lacks controls over listings, and parts of it feel empty.

**This is project A of four.** The owner wants all four; they are designed and built one at a time, in this order:

| Project | What | Status |
| --- | --- | --- |
| **A** | The console itself: both ways of working, listing controls, no empty screens, figures with comparisons, private sellers at the agents' level, the Dynasty-only features that need nothing else | This document |
| B | Following each deal from the accepted offer to registration, with tracking and automations (owner) | Own brainstorm later |
| C | Importing an agent's whole stock automatically from their agency software (Entegral, Prop Data and others) | Own brainstorm later. The commercial talks with those companies should start now (owner to-do). |
| D | Bringing in leads from the other portals (Property24, Private Property), by e-mail forwarding | Own brainstorm later |

A has to leave room for B, C and D (section 6.13), but builds none of them.

## 2. Goals

1. **Both ways of working (owner).** Agents and private sellers each get:
   - a **summary view** to glance at and act from;
   - a **workplace view** to run the day from.

   Neither is forced on anyone. Each lister chooses which opens first and switches with one tap.
2. **Full control over listings (owner):**
   - create;
   - edit;
   - photos;
   - copy;
   - pause and put back;
   - withdraw;
   - under offer, sold or let;
   - share and market.
3. **No empty screens (owner, the fills are Claude's calls).** Every area shows something useful, even for a new lister with no figures yet (section 6.9).
4. **Every figure has a comparison:** against last week, similar homes nearby, or how long homes in the area take to sell.
5. **Private sellers get the same console as agents,** without the agency-only parts.
6. **Payment by every route (owner).** Online once checkout exists, confirmed by an admin, and the cases in between, such as proof of payment sent but not cleared (section 6.10).
7. **Private sellers' small edits stay live (owner)** (section 6.11).
8. **The look:** refined Geist (owner), section 6.12.

## 3. Non-goals for project A

- **Deal tracking after "Deal".** A has the "Deal" stage. The tracker of steps to registration is project B.
- **Importing listings (C) and leads from other portals (D).** A prepares for them (section 6.13) but builds neither.
- **The online checkout itself** (card and instant EFT). A shows payment statuses and lets admins set them; "Pay online" appears once checkout exists.
- **Dynasty sending WhatsApp or SMS itself.** A uses WhatsApp links (`wa.me`) that open the lister's own WhatsApp, plus e-mail.
- **Bought sold-price data** (deeds data from Lightstone and others). It is a later cost decision for the owner.
- **AI features:** writing descriptions, summaries written by a model.
- **Boosts and paid placement.** These need online payment; they stay on `/pricing` as planned.

## 4. Anti-goals (a failure even if it works)

- **Losing a feature that exists today.** All of these must survive, moved or restyled:
  - reply times;
  - buyer demand;
  - the FFC and mandate records;
  - the printable listing report;
  - Price snapshot;
  - under offer, and mark sold or let;
  - tenancy applications;
  - Agency (principal view, team, enquiry hand-out);
  - the weekly e-mail.
- **Invented or estimated figures, or names behind counts.** Nobody sees who saved a home, who searched, or who viewed.
- **False urgency, pressure to buy, or dark patterns.**
- **"Coming soon" buttons** in the console.
- **Hiding or pausing a lister's form.** If a form is broken it gets fixed, and it goes to admin review (standing owner rule).
- **The same quantity showing different numbers on different screens.** Today a listing scores 75, 85% and "1 of 6" on three screens.
- **A patchwork look while the upgrade rolls out.** That is why the first step restyles every console screen at once (section 8).

## 5. Constraints

- **Stack:**
  - Next.js 16 (read `node_modules/next/dist/docs/` before writing code, per `AGENTS.md`);
  - React 19 with the React Compiler lint rules;
  - Tailwind v4;
  - Firebase (Auth, Firestore, Storage), served by Firebase App Hosting.
- **`firestore.rules` is the real lock;** the client-side `RoleGuard` is not.
  - Every rules change needs the owner's OK before it is deployed.
  - The rules changes this design needs are listed in section 7.
- **The live build serves images without the Next image optimiser** (found 15 Dec 2026). Ship images already sized and in WebP, and check `currentSrc` on live at desktop width.
- **Wording:**
  - plain and familiar, in sentence case;
  - "e-mail" with a hyphen;
  - no "Intelligence", "curated" or "Experience", no emoji;
  - "Speed to lead" becomes "Reply time", "Contact clicks" becomes "Phone and WhatsApp taps", and a private seller's "Seller report" becomes "Listing report".
- **POPIA:**
  - counts only, never names;
  - a comparison with other listers' listings needs at least 5 of them, and shows medians only;
  - personal details appear only where the lister already has them (their own buyers).
- **Collaboration:** follow `COLLABORATION.md`.
  - Work on a `<machine>/<task>` branch, one pull request per step, CI must pass, and merge on the same day.
  - Claims go in the PR description.
- **Decision 14 (the paid-package gate) stays.** Payment is now checked when a listing goes live, not when it is started (section 6.10).

## 6. The design

### 6.1 Approaches considered (owner picked 1)

| | Approach | Trade-off |
| --- | --- | --- |
| **1 (picked)** | **Upgrade in place, step by step.** Keep today's addresses (`/agent/*`, `/seller/*`), build the shared pieces once, and switch each screen over in turn. Each step goes live on its own. | Some screens are upgraded before others for a few weeks. The first step restyles every screen so the look is consistent. |
| 2 | Build a whole new console beside the old one, then switch everyone at once. | Nothing improves until it is all done, and two consoles have to be kept working. |
| 3 | A new console that each lister opts into. | Double the upkeep, and support gets harder ("which console are you on?"). |

A rebuild from scratch was dropped: it would throw away what already works, against the owner's rule to improve rather than rework.

### 6.2 Structure (Claude's call)

The same tabs for agents and private sellers. Agents get the extra parts in italics.

| Tab | Holds |
| --- | --- |
| **Today** | The summary or workplace view (section 6.3), whichever the lister chose |
| **Listings** | All listings (section 6.6) → one listing (section 6.7) |
| **Buyers** | The buyer inbox (today's Enquiries), viewings, tenancy applications |
| **Market** | Price snapshot (agents) or Price check (private sellers), plus area activity (section 6.8) |
| **Account** | Plan or packages and payments (section 6.10), e-mail settings, *profile, FFC and agency* |

- **Addresses stay:**
  - agents keep `/agent/dashboard`, `/agent/enquiries`, `/agent/listings`, `/agent/market`, `/agent/profile` and `/agency`;
  - private sellers keep `/seller/portal` as their Today and `/seller/listings/...`.
  - New pages, such as the private seller's Buyers and Account, sit under `/seller/`.
- **Agents' names for the tabs:** "Enquiries" may keep its name in the tab ("Buyers" is the proposal), and "Agency" stays a tab.
- **Who sees it (owner: any signed-in account may list privately):**
  - Any signed-in account can start a private listing. The stored `role` stays as it is (`buyer` for most), so becoming a lister is decided by owning at least one listing, not by a role claim.
  - A signed-in account with no listings that opens the seller portal sees one invitation to list a home ("New listing") and nothing else. With a first draft, the full console appears.
  - An agent whose FFC check is still pending lists as a private seller and pays per listing. Once verified, those listings stay private listings until their package ends; the agent can copy them onto their plan (Claude's call).
- **Phone:** the bottom bar has the same tabs (section 6.12).

### 6.3 The two views of Today (owner: both; layout as sketched here and in section 6.14)

**The choice of view:**
- a switch at the top of Today ("Summary · Workplace");
- the choice is remembered per account in `users/{uid}.consoleView`, with the default `"summary"`;
- either view opens the other in one tap.

**Summary view**, top to bottom:
1. **The greeting card.** The deep teal gradient card with the date, "Good morning, {first name}" with the name in gold, and one sentence that picks the most useful facts, in this order:
   - buyers waiting and the oldest wait;
   - the next viewing today;
   - one listing worth acting on (price high for the area, "sent back for changes", package or mandate ending, FFC ending).

   Two buttons: "Reply to buyers" (or the most urgent action) and "Open the workplace".
2. **Needs you today.** Rows sorted by urgency, each with one button that does the job:
   - unanswered buyers → WhatsApp;
   - viewings today and tomorrow → Directions;
   - listings sent back → Fix;
   - packages, mandates or the FFC ending → Extend / Record / Update;
   - payment needed → Pay or upload proof.

   It shows at most 5 rows; "See all" opens the full list, a page of its own and not the Buyers tab.
3. **This week.** Three figures, each against last week and against similar homes:
   - views;
   - saves plus phone and WhatsApp taps;
   - new buyers, with their sources (for example "6 Dynasty") and the median reply time.
4. **Your listings.** Cards showing:
   - the photo;
   - title, price, days live, listing score and buyers waiting;
   - a plain status ("On track", "Priced high", "Few views", "Sent back", "Under offer", "In transfer");
   - the "More" menu.
5. **Agents only, lower down:** the buyer pipeline and compliance (FFC and mandates). Both exist today and are kept.

**Workplace view:**
- Sub-tabs with counts: Inbox, Viewings, Listings, Deals, Market.
- **Inbox:**
  - the list on the left, oldest wait first, each row showing the name, a source badge, the listing, the kind (message, viewing request, show-day visitor) and how long it has waited;
  - the selected buyer on the right: their message, contact details, a stage row, quick replies, notes and history.
- **Below the inbox:** "Today" (the day's viewings and calls) and "Deals" (the buyers at stage Deal; B adds the tracker).
- **On a phone** the list and the buyer are separate screens.

**Buyer stages** (labels change; stored values stay, so no data moves):

| Stored | Label |
| --- | --- |
| `new` | New |
| `contacted` | Replied |
| `viewing` | Viewing set |
| `offer` | Offer |
| `won` | Deal |
| `lost` | Not going ahead (asks for a reason: price, area, bought elsewhere, no reply, other) |

Private sellers get all the stages, not only New and Contacted. This needs a rules change (section 7).

**Quick replies:**
- saved texts with the listing's name, link and show day filled in;
- they open the lister's WhatsApp or e-mail with the text ready, so Dynasty sends nothing in the lister's name;
- three come built in, and the lister can add their own (stored per account).

**Notes and history:**
- each stage change and note is kept with its date and who made it, in `inquiries/{id}/events`;
- the buyer panel shows them as a timeline;
- "Not going ahead" stores the reason.

**Viewings:**
- an enquiry moved to "Viewing set" asks for the date and time, stored on the enquiry as `viewingAt`;
- "Add to calendar" downloads an `.ics` file;
- "Viewings today and tomorrow" feeds Needs you and Today.

### 6.4 Sources (ready for D)

- Every buyer row shows a source badge.
- In A the sources are:
  - "Dynasty" (an enquiry or viewing request);
  - "Show day" (the QR register, section 6.8).
- A stores `source` on each enquiry, defaulting to `"dynasty"`, so D can add `"property24"` and `"privateproperty"` without changing the screens.

### 6.5 Figures and comparisons (Claude's calls)

| Figure | Definition | Comparison |
| --- | --- | --- |
| Views | Listing-page visits per day (`listing_stats`) | Last week; median of similar homes |
| Saves, phone and WhatsApp taps | `listing_stats.saves` and `contactClicks` | Last week |
| Enquiries per 100 views | enquiries ÷ views × 100 | Median of similar homes |
| Days live | Days since `publishedAt` | Median days on market of similar homes recorded as sold (`sales.daysOnMarket`); hidden until there are 5 such sales |
| Reply time | Median first reply, share within 1 h (`inquiries.firstRespondedAt`) | The lister's own last 30 days |
| Buyer demand | Matching saved searches, savers, who a price change reaches (`src/lib/server/listing-demand.ts`) | – |

**Similar homes:**
- same suburb, same home type, bedrooms one either side, asking price within ±15%;
- if the suburb has fewer than 5, widen to neighbouring suburbs, then the city, and say which was used.
- **They are used for activity comparisons only:** views, enquiries per 100 views, days live.

**Price position** ("Priced high", "8% above similar homes", and the greeting's "priced high for the area") uses one method only (Claude's call):
- the existing "Price against the area" in `src/lib/listing-insights.ts`, extended with the widening rule;
- that is: price per m², same home type, suburb then neighbouring suburbs then city, at least 5 listings, and **no price band**. A ±15% band would make a price comparison circular.
- Every screen that states a price position reads this one result.

**Where the medians come from:** a nightly job (on the existing `/api/cron/nightly`) writes them to `area_benchmarks/{key}`. It stores medians only, never listing ids.

**Counting:**
- while the previous period is incomplete (counting began 11 Nov 2026), show "Counting began 11 Nov" instead of a percentage change;
- one number format everywhere: `formatNumber` in `src/lib/formatters.ts` ("1,258"), the format prices already use;
- one period selector (7 / 30 / 90 days) on listing figures.

**What a view is:** one line under each chart says how a view is counted. The builder confirms how `/api/track` counts repeat visits and bots, and writes the line to match.

### 6.6 Listings tab

**Columns on a computer:**
- photo and title;
- status;
- price, with the last change ("cut 5% on 3 Dec");
- days live;
- listing score;
- views in the last 7 days against similar homes;
- buyers;
- package end date (private sellers) or mandate end date (agents);
- the "More" menu.

**On a phone:** cards.

**Sort, filter and bulk:**
- sort by any column;
- filter by status, "Needs you", and "Ending soon";
- agents get bulk pause, put back on the market, and print reports.

**Statuses:** Draft, Waiting for payment, Waiting for review, Sent back, Live, Under offer, Paused, Sold, Let, Withdrawn.
- These are labels over the stored `ListingLifecycleStatus` values in `src/lib/types/domain.ts`.
- "Waiting for payment" is new (section 6.10).
- "Withdrawn" is the label for `Archived`.

### 6.7 One listing

**Header:**
- photo, title, price, plain status, days live, and a comparison chip ("8% above similar homes");
- **one main button that follows the state:**
  - "Reply to {n} buyers";
  - "Fix {n} things";
  - "Pay to go live";
  - "Put back on the market";
  - "Extend";
- **Edit** next to it;
- **More** beside them.

**The "More" menu has three groups:**
- **Listing:**
  - Edit details;
  - Photos and cover (reorder and choose the cover outside the wizard);
  - Copy as new listing.
- **Market it:**
  - Share link and images;
  - Invite matching buyers;
  - Show-day board and QR;
  - Live report for the owner (agents) / Listing report (private sellers).
- **Status:**
  - Mark under offer / Back on the market;
  - Mark sold or let;
  - Pause;
  - Withdraw, shown in red.

**Pause:**
- it is hidden from search, its figures are kept, and it doesn't count towards the plan;
- "Put back on the market" within 30 days goes straight back without review;
- after 30 days it goes back through review.

**Withdraw:** sets `Archived`, after a confirmation. It can come back only as a copy.

**Who paused or archived it (Claude's call).** `Paused` and `Archived` already have other meanings: moderators use `Paused` for "Take out of search" and `Archived` for "Rejected" (`src/lib/moderation-decisions.ts`). So each listing stores the reason:
- `pausedBy`, one of `owner`, `moderator` or `payment`, plus `pausedAt`;
- `archivedReason`, one of `withdrawn` or `rejected`.

**What follows from that:**
- **Put back without review:** an owner may use "Put back on the market" without review only on a pause they made themselves (`pausedBy: owner`, under 30 days).
  - A moderator's pause stays until a moderator lifts it.
  - A payment pause lifts itself when cover arrives.
- **Big edits made while paused** go through the same pending review as big edits on a live listing (section 6.11). Putting a listing back can never publish an unchecked photo or address.
- **Labels:** "Withdrawn" is shown only for `archivedReason: withdrawn`. A moderator's rejection shows as "Not approved", with the moderator's note.

**Rules for both:**
- both go through a server route, next to `/api/listings/[id]/status` (see `src/lib/server/listing-status.ts`);
- both write an `audit_logs` entry;
- both e-mail no one.
- The owner's browser path to `Paused` and `Archived` (`ownerStatusAllowed()` in `firestore.rules`) is **closed**, along with editing a paused listing's fields directly (section 7).

**Copy as new listing (Claude's call):**
- copies every field and the photos into a new draft;
- the duplicate-photo check (`findExistingDuplicate` in `src/lib/photo-intake.ts`) skips photos from the same owner's own listings, and still blocks matches with anyone else's;
- the copy needs cover of its own like any listing (see owner question 4 in section 13 on time left on a private package).

**The page below the header:**
1. **Figures** (section 6.5).
2. **Views chart** with the events marked: price changes (from the new price history), photos changed, show days, under offer, paused.
3. **Try a different price:**
   - a slider or field;
   - "At R2,300,000 this home would match 5 saved searches (3 more), and the 2 people who saved it would be e-mailed about the lower price";
   - it uses `matchesCriteria` at any price;
   - counts only, rate-limited like `/api/listings/[id]/insights`;
   - nothing is saved until the lister edits the price.
4. **Buyer demand** (exists, kept).
5. **Price against the area** (exists, with the widening rule).
6. **Listing score.**
7. **Buyers for this listing**, with the funnel views → taps → enquiries → viewings → offers.
8. **Details:**
   - the facts;
   - the mandate (agents);
   - the history of moderation notes (new: the lister's own listing's notes, read through a server route, since `audit_logs` is for moderators only).

**Listing score (one function, `src/lib/listing-score.ts`):**
- It is out of 100, from these items, each with a weight the builder sets:
  - 8 or more photos and a chosen cover;
  - a description of 300 or more characters;
  - floor size;
  - floor plan;
  - video or 3D tour;
  - show day;
  - the True Cost fields;
  - solar and water backup.
- The same function feeds the wizard, the list and the page, and replaces `qualityScore ?? 75` (`src/lib/seller-listings.ts:161`), the wizard's own score, and `listingHealth` (`src/lib/listing-insights.ts:137`).
- It is stored on save, so lists don't recompute it.
- Each missing item links to its wizard step (the existing `?fix=` links).

**Before it goes live** (draft, waiting for payment, waiting for review, sent back): instead of zeros, show:
- review status with the promised time ("We check new listings within 1 working day");
- buyers already waiting ("3 buyers already have a search this home matches");
- the listing score with its fixes;
- a price check against the area.

### 6.8 Dynasty-only features in A

| Feature | What the lister sees | Rules |
| --- | --- | --- |
| **Try a different price** | Section 6.7 | Counts only |
| **Invite matching buyers** | "Invite to the show day" or "Tell them about the price". The lister sees how many it reached and who replies, never the list. | Dynasty e-mails people whose saved search matches and who have alerts on (`src/lib/email-prefs.ts`). At most once a week per listing, with an unsubscribe link. |
| **Show-day board and QR** | A printable A4 board: photo, price, QR code. On the day, a "4 signed in" counter. | Visitors scan and give their name, phone number and consent (POPIA). A server route takes it, rate-limited per listing and day. Each visitor arrives in Buyers with source "Show day". |
| **Live report for the owner** | A private read-only link the agent sends the home owner, updated daily: views, buyer demand, price position, the agent's note. | Stored in `report_links/{token}` with the listing, an expiry (default 90 days) and an on/off switch. It shows no buyer names. |
| **Reply-time badge** | "Usually replies within 1 hour" on the listing and the agent's profile | Shown only after 5 or more first replies in 90 days; worked out nightly |
| **Similar-homes comparisons** | Section 6.5 | At least 5 listings, medians only |

### 6.9 Filling the empty parts (owner: "looks right")

1. **Private seller's Today:** the same summary as agents (section 6.3).
2. **Listing before it goes live:** section 6.7.
3. **Prices and sales against the area:** widen the area step by step and say which was used. Deeds data is a later cost decision.
4. **New listers:** a getting-started card in place of empty charts, shown until there is a week of figures:
   - first listing;
   - profile photo;
   - FFC (agents);
   - WhatsApp number;
   - a link to how importing will work (C).
5. **Profile for an agent without an agency:** their public profile as buyers see it, with profile views, the reply-time badge, their listings and reviews (once reviews exist).
6. **Few Dynasty buyers at first:** "Invite matching buyers" (section 6.8).
7. **Totals with no comparison:** section 6.5. Market adds this week's new listings, price cuts and recorded sales in the lister's suburbs.

### 6.10 Payments and plan status (owner: every route; statuses are Claude's call)

- **"New listing" is always open.** Anyone may build and save drafts.
- **Review and payment run side by side** (Claude's call):
  - "Send for review" becomes a server route instead of the browser writing `Submitted`;
  - moderators review a listing whether or not it is paid for, so a lister isn't left waiting twice;
  - an approved listing goes live at once if it has cover;
  - without cover it is stored as `Approved` (already in `ListingLifecycleStatus` and the rules, unused today) and shown as "Waiting for payment", with "Pay online" (once checkout exists) or "Upload proof of payment";
  - when cover arrives (admin marks it paid, or "Allow while clearing"), the server publishes every `Approved` listing it covers, in the order they were approved, up to the plan's limit.
- **Choosing a package:**
  - a private seller picks Sell 30/90/180 or Rent 14/30/90 in the wizard's last step;
  - that creates `packages/{listingId}` with status "Not paid";
  - it replaces today's package request in `support_requests`, which isn't tied to a listing. The admin still sees it on the developer console's Enquiries page.

**Statuses** (one per agent plan, one per private listing package):

| Status | Lister can | Set by |
| --- | --- | --- |
| Not paid | Build drafts | – |
| Invoice sent | Build drafts and send for review; they wait for payment | Admin |
| Proof uploaded | Same as above. Admin decides: wait, or **Allow while clearing**, which lets listings go live until a deadline (default 3 working days) | Lister uploads; admin acts |
| Paid | Live after review | Checkout (later) or admin |
| Free or trial | Live after review, until an end date | Admin |
| Ending soon | E-mails 7 days and 1 day before | Automatic |
| Overdue | Grace period (default 7 days, set by admin), then the listings pause; they are never deleted | Automatic |

**Dates (owner: automatic from day one):**
- **Every paid plan and package has an end date,** and an overdue one pauses its listings by itself after the grace period, with no admin action needed (`pausedBy: payment`).
- **Agents' plans:**
  - "Mark paid" asks for the period paid (1, 3, 6 or 12 months; default 1) and sets the end date from it;
  - the free Discovery plan has no end date (Claude's call);
  - members of an agency follow their principal's plan, so an overdue principal pauses the members' listings too (as `resolvePlan` in `src/lib/agent-plans.ts` already shares the plan).
- **Private packages:**
  - the package's days start when the listing first goes live, so review time isn't counted (Claude's call);
  - an owner's pause doesn't stop the clock; a moderator's pause does, since it isn't the seller's doing (Claude's call).
- **Listings already live on the day A3 ships** without a plan or package record get 30 days to sort out payment. They are told by e-mail that day and in the console, and pause after the 30 days if nothing is recorded.
- **So the admin isn't caught out,** the admin side shows plans and packages ending in the next 7 days, and the admin gets one e-mail a day listing them.

**Admin side:**
- An admin can move any status in any direction, with a note.
- Each change writes `audit_logs` and e-mails the lister.
- If proof of payment hasn't cleared by its deadline, the admin is reminded first. The listing pauses only if the admin doesn't extend the deadline.
- These controls go on the developer console's Enquiries page (console part 4a already plans "Mark invoiced, mark paid, Activate plan").

**Invoices (owner: Dynasty makes it, or the admin attaches their own):**
- "Send invoice" creates a numbered PDF invoice with:
  - Dynasty's company and VAT details;
  - the lister's name;
  - the plan or package and its period;
  - the amount;
  - Dynasty's bank details;
  - a payment reference (the invoice number).
- Dynasty e-mails it to the lister and shows it under Account.
- Instead, the admin can upload an invoice made in their accounting software and type in its number, amount and reference.
- Invoice numbers run in sequence from a server-side counter, are never reused, and a sent invoice is never changed. A mistake is fixed with a credit note and a new invoice.
- The "Waiting for payment" screen shows the amount, the bank details and the reference to use.

**Relisting a withdrawn private listing (owner: time left carries over once):** if a withdrawn listing is copied and sent live within 6 months of withdrawing, the copy gets the days left on the old package, once. The old package is marked as used.

**What the lister sees:**
- **Account:**
  - plan or package;
  - status in plain words, with the next step;
  - live listings used against the plan's limit;
  - end date;
  - invoices and uploaded proofs.
- **On a private listing:** "Sell 90 · ends 2 Mar · Extend 30 days for R299" (prices from `src/lib/pricing.ts`).

**Data:**
- `plans/{uid}` for agents (extending today's `agent_plans`);
- `packages/{listingId}` for private listings;
- each holds the status, dates, proof file paths in Storage, and the history;
- the plan limit stays checked when a moderator approves (`src/lib/agent-plans.ts`).

### 6.11 Editing a live listing (owner: small edits stay live)

- **Agents:** unchanged; their edits stay live.
- **Private sellers:**
  - **Small changes stay live and are checked after:** price, show day, description, availability and the True Cost fields. These are flagged for moderators as "Changed while live".
  - **Big changes go back to review before they show:** photos, address, home type, listing type (sale or rent), and bedrooms or bathrooms. The live version stays up unchanged meanwhile.
- **How:**
  - the pending big change is kept as a draft copy of the listing (`properties/{id}/pending/current`);
  - the public listing changes only when the moderator approves it;
  - this replaces today's re-submit in `src/app/seller/listings/[id]/edit/page.tsx:404-410`;
  - a price change still triggers the nightly price-drop e-mail.

### 6.12 The look and phone use (owner: refined Geist)

- **Font:** Geist throughout (already loaded in `src/app/layout.tsx`). Figures use even-width digits (`font-variant-numeric: tabular-nums`). Two weights only, 400 and 500.
- **Colour:**
  - the brand teal `--brand` (#0b4d4e) with the existing light and dark values in `src/app/globals.css`;
  - **gold** for one highlight per screen (the name in the greeting, one key chip);
  - the light teal-grey page with white cards and fine borders.
- **Gradients:** only on the greeting card (deep teal to darker teal), the main buttons, and the listing photo placeholders.
- **Spacing:** an 8 px grid, generous padding (cards 20 to 24 px), one main action per card, and clear groups with plenty of space between them.
- **Components:** greeting card, figure tile (label, number, comparison line), action row, listing card, buyer row, source badge, status chip, the "More" menu, the stage row.
  - Each is built once (next to `src/components/dashboard-ui.tsx`) and used by both consoles.
- **Phone:**
  - the bottom tab bar has the five tabs, with a count of waiting buyers on Buyers;
  - lists become cards;
  - the listing page keeps a fixed action bar at the bottom ("Reply", "Edit", "More");
  - buttons are at least 44 px tall;
  - nothing scrolls sideways.
- **Dark mode:** follows the site's existing dark theme.

### 6.13 Ready for B, C and D (without building them)

- **B (deals):** the "Deal" stage is where B's tracker attaches. The workplace has a "Deals" sub-tab and the summary has an "In transfer" status, both reading B's data once it exists. In A they show only the buyers at stage Deal.
- **C (import):**
  - listings carry an optional `source` and `externalRef`;
  - the Listings tab has room for "Synced 08:10" or a sync error per listing;
  - A shows neither until C fills them.
- **D (outside leads):** `source` on each enquiry (section 6.4).

### 6.14 Layout sketches (from the mockups the owner approved)

The owner approved three mockups during the brainstorm. They were shown in the chat, not saved, so their layout is written down here. Sizes are for a computer screen; section 6.12 covers phones.

**Today, summary view** (one column, about 1040 px wide at most, centred):

```
┌─ greeting card (deep teal gradient) ───────────────────────────────┐
│ TUESDAY 15 DECEMBER                                                │
│ Good morning, Lerato   ← name in gold                              │
│ 2 buyers waiting, the oldest for 3 hours · viewing at 14:00        │
│ [Reply to buyers]  [Open the workplace]       Summary · Workplace  │
└────────────────────────────────────────────────────────────────────┘
Needs you today                                              See all
 ● Thabo M. asked about Waterkloof · 3 h            [WhatsApp]
 ● Viewing 14:00 · 12 Oak St, Brooklyn              [Directions]
 ● Sea Point flat sent back: 2 fixes                [Fix]
This week
 ┌ Views 412 ─────────┐ ┌ Saves and taps 37 ─┐ ┌ New buyers 9 ──────┐
 │ +18% on last week  │ │ +4 on last week    │ │ 6 Dynasty · 3 QR   │
 │ 1.3x similar homes │ │                    │ │ Median reply 42 min│
 └────────────────────┘ └────────────────────┘ └────────────────────┘
Your listings
 [photo] Family home in Waterkloof · R2,450,000 · 38 days · 82   (Priced high) ⋯
 [photo] Flat in Sea Point · R1,950,000 · 12 days · 91           (On track)    ⋯
```

**Today, workplace view:**

```
[Inbox 4] [Viewings 2] [Listings 6] [Deals 1] [Market]            Switch to summary
┌ Inbox, oldest wait first ─────┐ ┌ Thabo M. ──────────────────────────────────┐
│ Thabo M.  [Dynasty]  3 h      │ │ "Is the price negotiable? Can we view Sat?" │
│ Waterkloof · message          │ │ 082 … · thabo@…                            │
│ Anna K.   [Show day]  5 h     │ │ New ▸ Replied ▸ Viewing set ▸ Offer ▸ Deal  │
│ Waterkloof · show-day visitor │ │ [Send times] [Send the floor plan] [+ own]  │
│ …                             │ │ Notes and history (timeline)                │
└───────────────────────────────┘ └────────────────────────────────────────────┘
┌ Today ──────────────────────┐ ┌ Deals ─────────────────────────────────────┐
│ 14:00 viewing, Brooklyn     │ │ 1 buyer at stage Deal (B adds the tracker)  │
└─────────────────────────────┘ └────────────────────────────────────────────┘
```

**One listing** (main column, with a 210 px side column):

```
[photo] Family home in Waterkloof                              │ More menu (open):
        R2,450,000 · live 38 days · 4 bed house · Pretoria     │  Listing
        (Live) (8% above similar homes)                        │   Edit details
[Reply to 2 buyers]  [Edit]  [⋯ More]                          │   Photos and cover
┌ Views per day 15 ┐┌ Enquiries per 100 views 1.2 ┐┌ Days 38 ┐ │   Copy as new listing
│ Similar homes 11 ││ Similar homes 2.1           ││ Area 74 │ │  Market it
└──────────────────┘└─────────────────────────────┘└─────────┘ │   Share · Invite buyers
Views, last 30 days: line chart, dashed markers "New photos",  │   Show-day board and QR
"Show day"                                                     │   Live report for owner
Try a different price: slider, "Would match 5 saved searches   │  Status
(3 more), and e-mail the 2 people who saved it"                │   Under offer · Sold
                                                               │   Pause · Withdraw (red)
                                                               │ Listing score 82
                                                               │  + Floor plan
                                                               │  + Solar and water backup
```

## 7. Rules changes (each needs the owner's OK before deploy)

This is the complete list. The step that needs each one is in brackets.

1. **`mayStartListing()`** (A3): any signed-in account may create drafts of its own (owner, section 13).
   - Going live is gated on the server by the plan or package status (section 6.10).
   - No listing becomes public without cover and approval.
2. **Send for review and publish move to the server** (A3). The browser may no longer set `Submitted`, `Approved`, `Published`, `Paused` or `Archived` on its own listing.
   - That closes the paths `ownerStatusAllowed()` allows today, including moving an `Archived` listing back to `Submitted`.
   - A paused listing's fields may no longer be edited directly (A2).
3. **Enquiries** (A7):
   - private sellers may set every stage, not only `new` and `contacted`;
   - owners and the assigned agent may also write `viewingAt` and `lostReason` (today owners may write only `status`, `updatedAt` and `firstRespondedAt`).
4. **`inquiries/{id}/events`** (A7): readable and addable (never editable) by:
   - the listing's owner;
   - the agent the enquiry is assigned to (`assignedTo`);
   - their agency principal, who may add notes too.

   Only the server writes stage-change events.
5. **Private sellers' small edits on a live listing** (A8): the listed small fields (section 6.11) may change while `Published`. Today only agents may keep a listing published through an edit.
6. **`properties/{id}/pending/current`** (A8): writable by the owner, readable by the owner and moderators.
7. **`users/{uid}`** (A4, A7): the owner may write `consoleView` and `quickReplies` (an array of at most 20 short texts).
8. **`storage.rules`** (A3): owners may upload proof-of-payment files (PDF or image, at most 10 MB) to `payments/{uid}/...`. Only the owner and admins may read them.
9. **Server-only collections** (A3, A6, A9): `area_benchmarks`, `report_links`, `plans`, `packages`, `show_day_visitors`, `invites`. `report_links` is read only through a server route.

## 8. Delivery order (in place; one pull request each; each goes live on its own)

| Step | What |
| --- | --- |
| A1 | The refined Geist look on every console screen, plus the quick fixes: wording, "1 person", "Counting began 11 Nov", one number format, the line on what a view is, the private seller's report wording, the agent's return path after the wizard. No new features. |
| A2 | Listing controls: the "More" menu, Pause / Put back / Withdraw / Copy (with `pausedBy` and `archivedReason`), the one listing score. The pause and archive part of rules change 2. |
| A3 | Payments: "New listing" open for drafts, send for review on the server, "Waiting for payment", the statuses and admin controls, package choice in the wizard, proof upload, reminders. Rules changes 1, 2, 8 and 9. |
| A4 | Today summary view for agents and private sellers, with the view switch, the getting-started card and the before-live panel. The tabs of section 6.2 and the phone tab bar (section 6.12), showing only tabs whose pages exist; later steps add theirs. Rules change 7 (`consoleView`). |
| A5 | Listings tab: columns, sorting, filters, bulk actions, cards on phones |
| A6 | Listing page: comparisons (nightly medians), price history and the marked chart, "Try a different price" |
| A7 | Workplace view: inbox, buyer panel, the new stage labels and reasons, notes and history, quick replies, viewings with `.ics`. Rules changes 3, 4 and 7 (`quickReplies`). |
| A8 | Private sellers' small edits stay live. Rules changes 5 and 6. |
| A9 | Invite matching buyers, show-day board and QR register, live report for the owner, reply-time badge |
| A10 | Market: area activity; the profile as buyers see it |

## 9. Testing

- **Pure helpers** in `tests/*.test.mjs`:
  - listing score;
  - similar-homes selection and widening;
  - period maths and "counting began";
  - payment status transitions;
  - the small-or-big edit split;
  - the price-preview counts;
  - stage labels.
- **Browser on the emulators** (`npm run dev:emulators`) as `agent@` and `seller@`, at 1440, 1910 and 375 px wide, in light and dark. Check that the console log is clean.
- **On live after each deploy:** the changed screens at desktop and phone width, and images by `currentSrc`.
- **Rules tests** for every rules change.

## 10. Left to the builder

- Exact weights inside the listing score.
- The thresholds for the plain listing statuses ("Few views", "Priced high").
- Copy for the quick replies and the getting-started card, within the wording rules.
- Component file names and how they are split.
- The colour of each source badge (one ramp per source), and the exact gradient stops within the brand teals.
- How the nightly medians are batched.

## 11. Owner to-dos outside the build

- Start talks with the agency-software companies about sending listings to Dynasty (C).
- Choose the review time to promise private sellers ("within 1 working day" is assumed).
- Before A3 ships, supply Dynasty's company name, registration and VAT numbers, address and bank details for the invoices. They are stored in the server configuration, not in the repository.
- Later: whether to pay for deeds data (sold prices).
- Have a lawyer confirm that selling private listings fits the Property Practitioners Act. A public petition claims it doesn't; it is unverified.

## 12. Calls Claude made (for the owner to check)

1. The five tabs: Today, Listings, Buyers, Market, Account (section 6.2).
2. The new buyer-stage labels and the reasons asked for "Not going ahead" (section 6.3).
3. Private sellers get every stage, not only New and Contacted.
4. A paused listing comes back without review within 30 days.
5. "New listing" is always open, and payment is checked when the listing is sent for review (section 6.10).
6. The payment statuses and their defaults: a 3-working-day clearing window and a 7-day grace period.
7. Which edits count as small and which as big (section 6.11).
8. The rule for "similar homes": same suburb, same type, bedrooms one either side, price within 15%, at least 5 homes.
9. The reply-time badge appears after 5 first replies in 90 days.
10. The live report link expires after 90 days by default.
11. "Invite matching buyers" is limited to once a week per listing.
12. Review and payment run side by side; an approved listing without cover waits as `Approved`, shown as "Waiting for payment" (section 6.10).
13. Owner, moderator and payment pauses are told apart (`pausedBy`); only the owner's own pause comes back without review, and a moderator's rejection shows as "Not approved", not "Withdrawn" (section 6.7).
14. "Priced high" and every price position use price per m² against the area with no price band; "similar homes" is used for activity figures only (section 6.5).
15. Copying a listing reuses its photos; the duplicate-photo check ignores the owner's own listings (section 6.7).
16. Notes on an enquiry can be added by the owner, the assigned agent and the agency principal; nobody can edit or delete them (section 7).
17. A private package's days start when the listing first goes live; an owner's pause doesn't stop them, a moderator's pause does (section 6.10).
18. The free Discovery plan has no end date; "Mark paid" asks for the period paid (section 6.10).
19. An agent who listed privately while waiting for verification keeps those as private listings until their package ends (section 6.2).

## 13. Owner questions from the builder check

A fresh reviewer read this design as the engineer who would plan it. These four were left for the owner, who answered on 15 Dec 2026:

1. **Who may list privately?** Any signed-in account (section 6.2).
2. **Plan and package dates.** Automatic from day one: overdue plans and packages pause their listings by themselves after the grace period, and listings already live get 30 days to sort out payment (section 6.10).
3. **Invoices.** Dynasty makes a numbered PDF invoice, or the admin attaches their own (section 6.10).
4. **Time left on a withdrawn private listing.** Carries over once, if relisted within 6 months (section 6.10).

The reviewer's other six points (who paused a listing, the price comparison, the layout sketches, who may add notes, the full rules list, reusing photos when copying) were settled by Claude: see section 12, calls 12 to 16, and sections 6.14 and 7.
