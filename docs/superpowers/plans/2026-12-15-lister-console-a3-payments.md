# Lister console A3: payments, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone signed in can build a listing. A listing goes live once a moderator has approved it **and** a plan or package covers it. Admins record every way of paying (invoice, proof of payment, "allow while clearing", paid, free), and plan and package dates run by themselves.

**A3 ships as two pull requests,** each live on its own:
- **A3a, pay to go live** (Tasks 1 to 9): drafts open to everyone, sending for review on the server, "Waiting for payment", the payment statuses and the admin's controls, the package choice in the wizard, proof upload, what the lister sees, and rules changes 1, 2, 8 and 9.
- **A3b, invoices and dates that run themselves** (Tasks 10 to 14): numbered PDF invoices and credit notes, reminders, overdue pauses, the 30 days for listings that were live before payments, and the carry-over for a withdrawn private listing.

**Architecture:**
- **One pure module decides cover** (`src/lib/payments.ts`): the bill statuses, which phase a plan or package is in, whether it covers its listings, and how a status change moves the dates.
- **Every plan and package is a "cover record".** An agent's lives in `agent_plans/{uid}` (extended, not renamed). A private listing's lives in `packages/{listingId}`. Only the server writes either.
- **Sending for review and going live are server decisions.** The browser saves drafts only. "Send for review" is a new `submit` move on `PUT /api/listings/[id]/status`. Approval publishes the listing when it is covered and the plan has room; otherwise it waits as `Approved`.
- **`publishCovered(owner)` is the one place** that puts waiting listings live. It runs after every admin payment change, plan change, owner move that frees room, and (A3b) every night.
- **Rules close the browser path** to `Submitted`, `Approved` and `Published`, open drafts to every signed-in account, and let owners upload proof of payment. They are deployed only with the owner's OK, after the new code is live.

**Tech stack:** Next.js 16 (read `node_modules/next/dist/docs/` before writing code, per `AGENTS.md`), React 19 with the React Compiler lint rules, the Firebase Admin SDK on the server, Firestore and Storage rules, Node test scripts, and the emulator e2e runner.

**Spec:** `docs/superpowers/specs/2026-12-15-lister-console-design.md`. This plan builds:
- section 6.10: payments and plan status;
- section 6.2: who may list (any signed-in account; an agent awaiting verification lists privately);
- section 6.7: "Pay to go live" and the before-live state;
- section 6.6: the "Waiting for payment" label;
- section 7: rules changes 1, 2, 8 and 9;
- section 8: row A3;
- section 11: the invoice details the owner supplies.

**Where this plan differs from the design, for the owner to see:**
1. **Two pull requests instead of one.** A3 is about twice the size of A2. Invoices also need the owner's company and bank details, which A3a doesn't, so A3a can go live first.
2. **`agent_plans` keeps its name** (the design says `plans/{uid}`, "extending today's `agent_plans`"). The fields are added to the existing record, so no data moves, and the rules already keep it server-only.
3. **"Send for review" needs a chosen package, not an invoice.** The design's status table says a "Not paid" package can only build drafts, but it also says moderators review whether or not a listing is paid for, so a lister isn't left waiting twice. This plan follows the second: once a private seller has chosen a package, they can send the listing for review, and the review and the payment happen side by side. Say if moderators should only see listings once an invoice is out.
4. **An agent at their plan's limit isn't refused at approval any more.** The approved listing waits as "Waiting for room on your plan" and goes live by itself as soon as there is room: a listing paused, withdrawn, sold or let, or a bigger plan. Today the moderator's approval is refused with a message, and the moderator has to come back later. This follows the design's "publishes every Approved listing it covers, in the order they were approved, up to the plan's limit".
5. **Developer accounts are never billed,** as today (`resolvePlan` treats them as unlimited). To test the private seller's payment steps, use an ordinary account: any signed-in account can now list.
6. **Bank details and the payment reference** appear on "Waiting for payment" with A3b's invoices. Until then the screen says the invoice e-mail carries them, and the admin sends their own invoice as today.
7. **Invoices say "Invoice" with no VAT line** while Dynasty isn't VAT-registered (`VAT_REGISTERED = false` in `src/lib/pricing.ts`). A vendor that isn't registered may not charge or show VAT. Once registered, the same invoice becomes a "Tax invoice" with the VAT number and VAT lines.
8. **Working days skip weekends only,** not public holidays. The admin can extend any clearing deadline.
9. **An overdue agent plan falls back to the free Discovery plan** after its grace period. The 3 listings that went live first stay live; the rest pause (`pausedBy: payment`) and come back by themselves once the plan is paid.
10. **A clearing deadline that passes:** the admin is e-mailed that morning, and the listings pause the next night unless the admin has extended the deadline or marked it paid.
11. **The 30 days for listings that were live before payments** count from the day A3b ships, because nothing pauses a listing before A3b. A paid agent plan recorded before A3 (no end date) gets an end date 30 days after A3b ships, unless the admin records its real period first.
12. **Dynasty's invoice details** are stored in `platform_config/invoicing`, edited from the developer console. They are never in the repository.
13. **The invoice PDF is made by a small writer in the code,** not a new package.
14. **Admins open proof-of-payment files through the developer console** (a server route that records each opening), not through a direct Storage link.
15. **On `/pricing`, a private package's "Request this package" becomes "List your home",** because the package is now chosen when the listing is sent for review. Agent plans are still requested from `/pricing` and billed from the developer console.

## Global constraints

- **Wording:**
  - plain and in sentence case;
  - "e-mail" with a hyphen;
  - no "Intelligence", "curated" or "Experience", no emoji;
  - money with `formatZAR`, dates with `formatDate` (`src/lib/formatters.ts`).
- **No "coming soon".** "Pay online" is not shown anywhere until checkout exists.
- **No pressure to buy.** No package is chosen in advance, nothing counts down, and nothing is called "limited".
- **Never hide or pause a lister's form.** Every account can open the wizard and save a draft. A failed "send for review" keeps the draft and says why.
- **Decision 14 holds, moved:** payment is checked when a listing goes live, not when it is started.
- **Nothing becomes public without approval and cover.** The browser can't set `Submitted`, `Approved` or `Published`. Only `decideListing` and `publishCovered` set `Published` from `Approved` or a payment pause.
- **Every payment change writes an `audit_logs` entry** (`actorId`, `actorEmail`, `action: "payment.<what>"`, `resource: "packages/<id>"` or `"agent_plans/<uid>"`, `details`, `createdAt`) **and e-mails the lister.** Payment e-mails have no switch in `/console/flags`: they are about the lister's own money (`MAIL_SWITCH` value `null`).
- **Proof-of-payment files are private:** only their owner and admins see them, and nobody can list the folder.
- **Rules changes are merged with the code, but deployed only after the owner says yes, and only once the new version is live** (`/api/platform/build` shows the merge commit). The old site writes `Submitted` from the browser, which the new rules refuse. Deploy with `npm run firebase:deploy:rules` and `npm run firebase:deploy:storage`; never `firebase deploy` directly (`docs/DEPLOYMENT.md`).
- **Follow `COLLABORATION.md`:**
  - branches `DESKTOP-1794DH9/lister-console-a3a` and `DESKTOP-1794DH9/lister-console-a3b`;
  - one pull request each;
  - CI must pass;
  - claims go in the PR description.

## Review focus

1. **No listing goes live without approval and cover.** The browser can't write `Submitted`, `Approved` or `Published` (Task 8 rules tests). `decideListing` publishes only a covered listing with room (Task 4 e2e). `publishCovered` never lifts an owner's or a moderator's pause (Task 4 e2e).
2. **A plan's limit is never passed by automatic publishing.** Waiting listings go live in the order they were approved, up to the room left (Task 4 e2e).
3. **Dates.**
   - A package's days start on its first day live.
   - An owner's pause doesn't stop the clock; a moderator's does.
   - "Ending soon" starts 7 days before the end.
   - "Overdue" starts at the end, and the pause comes after the grace period.
   - The boundaries are exact (Task 1 tests).
4. **Invoice numbers are never reused or changed.** The number comes from a counter in a transaction, an invoice record is create-only, and a mistake is corrected with a credit note (Task 10 tests).
5. **Proof of payment:** only the owner uploads, into their own folder; only the owner and admins read; nobody lists the folder (Task 8 storage rules tests).
6. **Listings that were live before payments** get exactly 30 days, are e-mailed once, and a developer's listings are never touched (Task 12 e2e).

---

# Part A3a: pay to go live

### Task 1: The cover rules (pure)

**Files:**
- Create: `src/lib/payments.ts`
- Test: `tests/payments.test.mjs` (new, added to `.github/workflows/ci.yml`)

**Interfaces:** `src/lib/payments.ts` is pure, with no imports apart from `import type`. Times are ISO strings in, ISO strings out; `now` is a `Date`.
- `BILL_STATUSES = ["not_paid", "invoice_sent", "proof_uploaded", "paid", "free"] as const`, `type BillStatus`.
- `GRACE_DAYS = 7`, `ENDING_SOON_DAYS = 7`, `CLEARING_WORKING_DAYS = 3`, `PLAN_MONTHS = [1, 3, 6, 12] as const`.
- `type BillItem`:
  - `{ kind: "package"; packageId: string; days: number; amountZAR: number }`
  - `{ kind: "extension"; days: number; amountZAR: number }`
  - `{ kind: "plan"; planId: string; months: number; amountZAR: number | null }`
- `type CoverChange = { at: string; by: string; from: BillStatus; to: BillStatus; note: string }`
- `type CoverRecord`:
  - `status: BillStatus`: the latest bill's status;
  - `item: BillItem | null`: what that bill is for (null for the pre-payments grace, Task 12);
  - `planId?: string`: an agent plan's plan in force;
  - `startsAt: string | null`: a package's first day live, a plan's first paid day;
  - `endsAt: string | null`: the end of the cover in force; null while a paid package waits to go live, or for free cover without an end;
  - `graceDays: number`;
  - `clearingUntil: string | null`: "allow while clearing" deadline;
  - `history: CoverChange[]`.
- `type CoverPhase = "not_paid" | "invoice_sent" | "proof_uploaded" | "clearing" | "paid" | "free" | "ending_soon" | "overdue" | "ended"`
- `coverState(r: CoverRecord, now: Date): { phase: CoverPhase; covered: boolean; endsAt: string | null; pauseAt: string | null }`. First match wins:
  1. `status === "proof_uploaded"` and `now <= clearingUntil`: `clearing`, covered, `pauseAt = clearingUntil`.
  2. `endsAt` set and `now >= endsAt + graceDays`: `ended`, not covered.
  3. `endsAt` set and `now >= endsAt`: `overdue`, covered, `pauseAt = endsAt + graceDays`.
  4. `endsAt` set and `endsAt - now <= ENDING_SOON_DAYS`: `ending_soon`, covered.
  5. `endsAt` set: covered; the phase is the bill's status, except `paid`/`free` stay `paid`/`free` (an open extension bill shows as `invoice_sent` and so on while the cover runs).
  6. No `endsAt`: covered only if the status is `paid` or `free`; the phase is the status.
- `coverWords(state, formatDate: (iso: string) => string): { label: string; next: string }` for the lister:

| Phase | Label | Next step |
| --- | --- | --- |
| `not_paid` | Not paid yet | We'll e-mail you an invoice. |
| `invoice_sent` | Invoice sent | Pay it, then upload proof of payment here. |
| `proof_uploaded` | Proof of payment received | We'll confirm once the payment clears. |
| `clearing` | Live while your payment clears | Until {pauseAt}. We'll confirm once it clears. |
| `paid` | Paid | Ends {endsAt}. / Its days start when it goes live. |
| `free` | Free | Until {endsAt}. / (nothing) |
| `ending_soon` | Ends {endsAt} | Extend it to stay live. |
| `overdue` | Overdue | Pay by {pauseAt}, or its listings pause. |
| `ended` | Ended | Its listings are paused until it's paid. |

- `setBillStatus(r, to, opts, now): { ok: true; record: CoverRecord } | { ok: false; error: string }`, with `opts = { by: string; note: string; months?: number; endsAt?: string | null; clearingUntil?: string | null }`:
  - `note` is required ("Add a note: the lister sees what changed, and the note stays in the history.").
  - `paid`:
    - plan: `months` must be in `PLAN_MONTHS`; the period starts at the current `endsAt` if it is still in the future and `item.planId === planId`, otherwise now; `planId` becomes `item.planId`; `startsAt` is kept or set to now.
    - package: if `startsAt` is set (it went live while clearing), `endsAt = startsAt + days`; otherwise it stays null until it goes live.
    - extension: `endsAt` becomes the current end plus `days` if still inside its grace, otherwise now plus `days`.
    - `item: null`: refused ("Choose what was paid for first.").
    - `clearingUntil` is cleared.
  - `free`: `endsAt` from `opts` (a date, or null for no end); `startsAt` is kept or set to now.
  - `proof_uploaded`: `clearingUntil` from `opts` (null when the lister uploads; a date when the admin allows while clearing).
  - `not_paid`, `invoice_sent`: only the status changes; `clearingUntil` is cleared. The dates of cover already in force stay. To end cover, the admin sets the dates (`setCoverDates`).
  - Every change appends `{ at, by, from, to, note }` to `history`.
- `setCoverDates(r, { endsAt, graceDays }, by, note, now)`: the admin's direct control, returning the same `{ ok, record } | { ok, error }` as `setBillStatus`. `graceDays` is 0 to 60, and a note is required.
- `startCover(r, liveAtIso)`: on the first day live. If `startsAt` is null and the cover is `paid`, `free` or clearing, set `startsAt`. A paid package with no `endsAt` gets `endsAt = liveAt + days`.
- `stopClock(r, fromIso, toIso)`: a moderator's pause; it moves `endsAt` later by the paused time (never earlier).
- `addWorkingDays(iso, n)`: skips Saturdays and Sundays in SAST (UTC+2, no daylight saving).
- `addMonths(iso, n)`: calendar months in SAST; the day is clamped to the month's end.
- `packageBill(pkg: { id; durationDays; priceZAR })`: the `BillItem` for a package from `src/lib/pricing.ts`.

- [ ] **Step 1: Write the failing test** `tests/payments.test.mjs`.

```js
import assert from "node:assert/strict";
import { addMonths, addWorkingDays, coverState, setBillStatus, setCoverDates, startCover, stopClock, packageBill } from "../src/lib/payments.ts";
import { listingPackages } from "../src/lib/pricing.ts";

const DAY = 86_400_000;
const now = new Date("2026-12-15T08:00:00Z"); // a Tuesday
const at = (ms) => new Date(now.getTime() + ms).toISOString();
const base = { status: "not_paid", item: packageBill(listingPackages.find((p) => p.id === "sell-90")), startsAt: null, endsAt: null, graceDays: 7, clearingUntil: null, history: [] };

// Working days and months.
assert.equal(addWorkingDays("2026-12-15T08:00:00Z", 3), "2026-12-18T08:00:00.000Z");
assert.equal(addWorkingDays("2026-12-18T08:00:00Z", 3), "2026-12-23T08:00:00.000Z", "over a weekend");
assert.equal(addMonths("2026-01-31T08:00:00Z", 1), "2026-02-28T08:00:00.000Z");

// Phases and cover.
assert.deepEqual(coverState(base, now), { phase: "not_paid", covered: false, endsAt: null, pauseAt: null });
assert.equal(coverState({ ...base, status: "paid" }, now).covered, true, "paid, waiting to go live");
assert.equal(coverState({ ...base, status: "free" }, now).phase, "free");
assert.equal(coverState({ ...base, status: "paid", endsAt: at(10 * DAY) }, now).phase, "paid");
assert.equal(coverState({ ...base, status: "paid", endsAt: at(7 * DAY) }, now).phase, "ending_soon");
const overdue = coverState({ ...base, status: "paid", endsAt: at(-1) }, now);
assert.deepEqual([overdue.phase, overdue.covered, overdue.pauseAt], ["overdue", true, at(7 * DAY - 1)]);
const ended = coverState({ ...base, status: "paid", endsAt: at(-7 * DAY) }, now);
assert.deepEqual([ended.phase, ended.covered], ["ended", false], "exactly at the grace end");
assert.equal(coverState({ ...base, status: "free", endsAt: at(-1), graceDays: 0 }, now).phase, "ended", "no grace");
assert.equal(coverState({ ...base, status: "proof_uploaded", clearingUntil: at(3600_000) }, now).phase, "clearing");
const cleared = coverState({ ...base, status: "proof_uploaded", clearingUntil: at(-1) }, now);
assert.deepEqual([cleared.phase, cleared.covered], ["proof_uploaded", false], "the clearing deadline has passed");
const extending = coverState({ ...base, status: "invoice_sent", item: { kind: "extension", days: 30, amountZAR: 299 }, endsAt: at(30 * DAY) }, now);
assert.deepEqual([extending.phase, extending.covered], ["invoice_sent", true], "an open extension bill while the cover runs");

// Status changes.
assert.equal(setBillStatus(base, "paid", { by: "a", note: "" }, now).ok, false, "a note is required");
let r = setBillStatus(base, "paid", { by: "a", note: "EFT 12 Dec" }, now);
assert.ok(r.ok);
assert.equal(r.record.endsAt, null, "a package's days start when it goes live");
r = { ok: true, record: startCover(r.record, now.toISOString()) };
assert.equal(r.record.endsAt, at(90 * DAY));
assert.equal(r.record.history.at(-1).from, "not_paid");
const plan = { ...base, item: { kind: "plan", planId: "team", months: 3, amountZAR: 799 }, planId: "solo" };
assert.equal(setBillStatus(plan, "paid", { by: "a", note: "x", months: 2 }, now).ok, false);
assert.equal(setBillStatus(plan, "paid", { by: "a", note: "x", months: 3 }, now).record.endsAt, "2027-03-15T08:00:00.000Z");
const renewing = { ...plan, planId: "team", status: "invoice_sent", endsAt: "2027-01-10T08:00:00.000Z" };
assert.equal(setBillStatus(renewing, "paid", { by: "a", note: "x", months: 3 }, now).record.endsAt, "2027-04-10T08:00:00.000Z", "a renewal runs on from the end");
const ext = { ...base, status: "invoice_sent", item: { kind: "extension", days: 30, amountZAR: 299 }, startsAt: at(-85 * DAY), endsAt: at(5 * DAY) };
assert.equal(setBillStatus(ext, "paid", { by: "a", note: "x" }, now).record.endsAt, at(35 * DAY));
assert.equal(setBillStatus({ ...base, item: null }, "paid", { by: "a", note: "x" }, now).ok, false);
const clearing = setBillStatus(base, "proof_uploaded", { by: "a", note: "Allowed while clearing", clearingUntil: addWorkingDays(now.toISOString(), 3) }, now).record;
assert.equal(coverState(clearing, now).covered, true);
const backToUnpaid = setBillStatus({ ...base, status: "paid", startsAt: at(-10 * DAY), endsAt: at(80 * DAY) }, "not_paid", { by: "a", note: "Payment reversed" }, now).record;
assert.equal(backToUnpaid.endsAt, at(80 * DAY), "moving a status back leaves the dates; setCoverDates ends cover");
assert.equal(setCoverDates(backToUnpaid, { endsAt: now.toISOString(), graceDays: 0 }, "a", "Ended", now).ok, true);

// A moderator's pause stops the clock.
assert.equal(stopClock({ ...base, status: "paid", endsAt: at(10 * DAY) }, at(-3 * DAY), now.toISOString()).endsAt, at(13 * DAY));
assert.equal(stopClock({ ...base, status: "paid", endsAt: null }, at(-3 * DAY), now.toISOString()).endsAt, null);
console.log("payments: all passed");
```

- [ ] **Step 2: Run it.** Run: `node tests/payments.test.mjs`. Expected: FAIL, the module is not found.
- [ ] **Step 3: Implement `src/lib/payments.ts`.** Add `coverWords` with the table above. Use the wording rules.
- [ ] **Step 4: Run it.** Expected: `payments: all passed`. Add the step to `.github/workflows/ci.yml` after `listing-copy`.
- [ ] **Step 5: Commit** "The cover rules: bill statuses, phases and dates".

---

### Task 2: Cover on the server

**Files:**
- Create: `src/lib/server/payments.ts`
- Modify:
  - `src/lib/agent-plans.ts`: `PlanRecord.status` stays `"active" | "ended"`, now computed by the server from `coverState`. Remove `approvalRefusal` (Task 4 replaces it). `putBackRefusal` stays.
  - `src/lib/server/agent-plans.ts`: `readPlanRecord` reads the cover fields and maps them to `PlanRecord`. A legacy `status: "active"` with no `status` of a bill counts as `paid` with no end. `setAgentPlan(uid, planId, liveListings, months, by)` takes `months` (default 1) and writes a cover record through `setBillStatus`.
  - `src/app/api/admin/agent-plans/route.ts` and `src/app/admin/agents/plan-control.tsx`: send `months` (1, 3, 6 or 12; default 1).
- Test: `tests/agent-plans.test.mjs` (extend)

**Interfaces** (`src/lib/server/payments.ts`, `import "server-only"`):
- `PACKAGES = "packages"`.
- `readPackage(listingId): Promise<CoverRecord & { ownerId: string; listingId: string } | null>` and `readPlanCover(uid): Promise<CoverRecord | null>`.
- `listingCover(listing: { id: string; ownerId: string }, now = new Date()): Promise<{ covered: boolean; waitingFor: "payment" | "room" | null; scope: PlanScope }>`:
  - an `unlimited` scope (developers, admins, moderators) is covered;
  - a listing with a package uses the package (an agent who listed privately before verification keeps the package until it ends, design section 6.2);
  - a `plan` scope is covered if `liveCountFor(owner, plan, listing.id) < limit` (otherwise `waitingFor: "room"`);
  - a `private` or `unverified` scope with no covering package is `waitingFor: "payment"`.
- `choosePackage(listingId, packageId, caller)`:
  - refuses a package whose audience doesn't match `listingType` (sale or rent);
  - creates `packages/{listingId}` (`ownerId`, `listingId`, `status: "not_paid"`, `item: packageBill(...)`, dates null, `graceDays: 7`, `history: []`, `createdAt`);
  - while `not_paid` or `invoice_sent`, a new choice replaces the item and sets the status back to `not_paid` (an invoice for the old package no longer matches), with a history note;
  - once paid or free, it can't change ("This listing's package is already paid for.").
- `publishCovered(ownerUid, by: { uid: string; email: string | null }): Promise<number>`:
  - takes the owners counted by the owner's plan (`countedOwners`, exported from `src/lib/server/agent-plans.ts`);
  - finds their listings that are `Approved`, or `Paused` with `pausedBy: "payment"`;
  - orders them by `moderatedAt` (oldest first);
  - for each, in its own transaction that re-reads the status:
    - if `listingCover` says covered: set `status` (`Published`, or `pausedFrom` for a payment pause), `publishedAt` if it has none, delete `waitingFor` and the pause fields, call `startCover` on its package, and write `audit_logs` `listing.publishCovered`;
    - otherwise set `waitingFor` and leave it.
  - Returns how many went live.

- [ ] **Step 1: Extend `tests/agent-plans.test.mjs`** so `resolvePlan` with an `ended` record falls back to Discovery, and the removed `approvalRefusal` is gone from the import. Run it; expected FAIL.
- [ ] **Step 2: Implement** the interfaces above. Keep the reading and counting in `agent-plans.ts`; put cover decisions in `payments.ts`.
- [ ] **Step 3: Run** `node tests/agent-plans.test.mjs` and `npx tsc --noEmit`. Expected: pass.
- [ ] **Step 4: Commit** "Cover records for plans and packages on the server".

---

### Task 3: Send for review through the server; drafts open to everyone

**Files:**
- Modify:
  - `src/lib/listing-status.ts`: `OWNER_MOVES` gains `"submit"`. `planOwnerMove(listing, "submit")` goes from `Draft` or `Needs changes` to `Submitted` (`set: { submittedAt }`, `action: "listing.submit"`). Anything else is refused ("This listing is already {label}."). The wizard sends it, not the More menu, so `ownerMoves` leaves it out and `MOVE_COPY` becomes `Record<Exclude<OwnerMove, "submit">, MoveCopy>`.
  - `src/lib/server/listing-status.ts`: `applyOwnerMove` for `submit`:
    - it refuses missing essentials with the wizard's own words ("Still needed: a photo, the city.");
    - for a `private` or `unverified` scope without a covering package it needs `packageId` in the body ("Choose a package to send it for review.") and calls `choosePackage`;
    - the transaction deletes `moderationFeedback`.
  - `src/app/api/listings/[id]/status/route.ts`: the body doc comment gains `submit` and `packageId`.
  - `src/components/listing-wizard.tsx`:
    - "Send for review" saves the listing as `Draft` (create or update), then calls `PUT /api/listings/[id]/status` `{ move: "submit", packageId }`;
    - an agent's edit of a live listing keeps its status, as today (`keepsStatus`);
    - if the submit fails after the draft was saved: "Saved as a draft, but it wasn't sent for review: {reason}" and the wizard stays open;
    - step 6 shows **"Choose a package"** for a private seller (`packagesFor(listingType)`, each with its name, days, price and note, and nothing chosen in advance), with the line "We check your listing and e-mail you an invoice. It goes live once both are done.";
    - "Send for review" stays disabled until a package is chosen, with that reason shown;
    - a listing whose package is already paid shows the package name instead of the choice.
  - `src/lib/seller-listings.ts`: `createSellerListing` always writes `Draft` and returns the id (it does). `updateSellerListing` with `Submitted` is no longer called; its `Submitted` branches go.
  - `src/app/api/account/plan/route.ts`: also returns `needsPackage` (scope `private` or `unverified`) and, with `?listingId=`, the listing's package (`item`, `coverWords`).
  - `src/app/seller/listings/new/page.tsx`: remove `PackageRequired`; every signed-in account reaches the wizard. Agents and admins return to `/agent/listings`, everyone else to `/seller/portal`.
  - `src/lib/server/listing-copy.ts`: remove `mayCopy` and its two messages; any owner may copy their listing into a draft.
  - `src/components/listing-actions-menu.tsx`: "Copy as new listing" for everyone; remove `WITHDRAW_BODY_NO_COPY` and its use (`src/lib/listing-status.ts`).
- Test: `tests/listing-status.test.mjs` (extend)

- [ ] **Step 1: Extend the test.**

```js
const draft = { status: "Draft" };
assert.deepEqual(planOwnerMove(draft, "submit", NOW).status, "Submitted");
assert.equal(planOwnerMove({ status: "Needs changes" }, "submit", NOW).status, "Submitted");
for (const status of ["Submitted", "Approved", "Published", "Paused", "Archived"]) {
  assert.equal(planOwnerMove({ status }, "submit", NOW).ok, false, status);
}
assert.ok(!ownerMoves(draft, NOW).includes("submit"), "the wizard sends it, not the More menu");
```

- [ ] **Step 2: Run** `node tests/listing-status.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the planner, the server move, the wizard and the pages above.
- [ ] **Step 4: Run** the unit tests, `npx tsc --noEmit` and `npm run lint`. Expected: pass.
- [ ] **Step 5: Commit** "Send for review through the server; anyone can start a listing".

---

### Task 4: Approval waits for cover

**Files:**
- Modify:
  - `src/lib/server/moderation-decision.ts`: before the transaction, approval asks `listingCover`.
    - Covered: `Published` as today, plus `startCover` on the package in the same transaction.
    - Not covered: `Approved`, with `waitingFor: "payment"` or `"room"`.
    - Returns `{ status, waitingFor }`.
    - The plan-count race outside the transaction stays as today; `publishCovered` corrects it.
  - `src/lib/server/console-listings.ts` and `src/app/api/admin/moderation/route.ts`: the messages "Approved: the listing is live.", "Approved: it goes live once it's paid for." and "Approved: it goes live once their plan has room."
  - `src/app/console/listings/listing-drawer.tsx:189`: the line under "Approve" says the listing goes live once it is paid for and the plan has room.
  - `src/lib/server/listing-status.ts` (after `pause` and `withdraw`) and `src/lib/server/sales.ts` (after sold or let): call `publishCovered(ownerId)`. Its errors are logged; they never undo the move.
  - `src/lib/listing-labels.ts`: `statusView` takes `waitingFor`. `Approved` reads "Waiting for payment", or "Waiting for room on your plan" for `waitingFor: "room"`. Pass `waitingFor` through `SellerListing`, `ListingForEdit` and the agent rows.
  - `firestore.rules`: `waitingFor` and `submittedAt` join `ownerProtectedFields()` and the create rule's `hasAny` list.
- Test:
  - `tests/listing-labels.test.mjs` (extend);
  - `tests/e2e/payments.e2e.mjs` (new; the runner picks it up).

- [ ] **Step 1: Write the failing tests.** Labels:

```js
assert.equal(statusView({ status: "Approved" }).label, "Waiting for payment");
assert.equal(statusView({ status: "Approved", waitingFor: "room" }).label, "Waiting for room on your plan");
```

  `tests/e2e/payments.e2e.mjs` asserts, with an ordinary account (`private1`), an agent on Discovery (`agent1`, verified) and an admin:
  1. `private1` creates a `Draft` through the Admin SDK; `submit` without `packageId` → 400 "Choose a package"; with `sell-90` on a rental → 400; with `sell-90` → `Submitted`, and `packages/<id>` is `not_paid`.
  2. The admin approves → `Approved`, `waitingFor: "payment"`, not public.
  3. The package is marked paid (`setBillStatus` on the record, then `publishCovered`, both called directly; Task 5 adds the admin's route) → `Published`, `publishedAt` set, the package's `startsAt` today and `endsAt` 90 days on.
  4. `agent1` with 3 live listings: a 4th approved → `Approved`, `waitingFor: "room"`. `agent1` pauses one → the 4th is `Published` at once. The paused one stays paused (`pausedBy: "owner"`).
  5. A listing with `pausedBy: "moderator"` never goes live through `publishCovered`.
  6. A package set to `proof_uploaded` with a clearing deadline (written directly; Task 6 adds the upload) → live; once the deadline passes, `listingCover` says not covered (the pause itself is A3b's).
  7. A developer's listing is approved straight to `Published`, with no package.
- [ ] **Step 2: Run them.**
  - `node tests/listing-labels.test.mjs`
  - `E2E_ONLY=payments npx --yes firebase-tools@15.37.0 emulators:exec --config .firebase-e2e-ports.json --only auth,firestore --project demo-dynasty-rules "node tests/e2e/run.mjs"`

  Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both again and the existing `console-listings` and `listing-controls` e2e files. Expected: pass. In `listing-controls.e2e.mjs`, the old "agent at limit is refused" case changes to "waits as room".
- [ ] **Step 5: Commit** "Approved listings wait for payment or room, then go live by themselves".

---

### Task 5: The admin's payment controls

**Files:**
- Create:
  - `src/lib/server/console-payments.ts`
  - `src/app/api/console/payments/route.ts`
  - `src/app/console/enquiries/payments-panel.tsx`
  - `src/app/console/enquiries/payment-drawer.tsx`
- Modify:
  - `src/app/console/enquiries/page.tsx`: a "Payments" choice beside the form types, with its count of open bills;
  - `src/lib/server/console-enquiries.ts`: on a plan request, `activatePlan` becomes "Bill this plan". It creates or updates the agent's cover record with the plan item (the plan in force stays until paid) and closes the request;
  - `src/lib/server/mail.ts` (`MailKind` gains `"payment_update"` and `"payment_admin"`, both `null` in `MAIL_SWITCH`);
  - `src/lib/server/mail-templates.ts` (`paymentUpdateEmail`, `paymentAdminEmail`).

**Interfaces:**
- `GET /api/console/payments` (`requireConsoleCaller`): rows for every package and paid or billed plan with:
  - owner name;
  - listing title (packages);
  - item;
  - phase and words;
  - `endsAt`, `clearingUntil`, proofs and history;
  - how many of its listings are live or waiting.

  It is sorted with open bills and clearing first, then ending soonest.
- `POST /api/console/payments` with `{ kind: "package" | "plan", id, action }`, where `action` is one of:
  - `{ do: "status", to, note, months?, endsAt?, clearingUntil? }`;
  - `{ do: "dates", endsAt, graceDays, note }`;
  - `{ do: "item", packageId? | planId?, months?, note }`, which sets what a bill is for.

  Each action runs `setBillStatus` / `setCoverDates` in a transaction, then writes `audit_logs` and a console event (`payments.<do>`), e-mails the lister (`paymentUpdateEmail`: what changed, the new words, the next step and a link to their account page), and calls `publishCovered`.
- **The drawer** shows the history and gives these controls:
  - "Mark invoice sent";
  - "Mark paid" (plans: period 1, 3, 6 or 12 months, default 1);
  - "Allow while clearing" (deadline defaulting to 3 working days, editable);
  - "Free or trial" (end date, optional);
  - "Back to not paid";
  - "End date and grace" (default 7 days).

  Every control needs a note. Proofs open through Task 6's route.

- [ ] **Step 1: Extend `tests/e2e/payments.e2e.mjs`.** Every action is recorded in `audit_logs` and the record's history. A missing note → 400. `months: 2` → 400. A plan marked paid for 3 months sets `planId` and `endsAt`. The lister's e-mail is logged in `mail_log` (kind `payment_update`). Run it; expected FAIL.
- [ ] **Step 2: Implement** the server code, then the panel and drawer in the console's own components (`../_components/ui`).
- [ ] **Step 3: Run** the e2e and check the panel in the browser at 1440 and 375 px. Expected: pass; the console log is clean.
- [ ] **Step 4: Commit** "Payment controls in the developer console".

---

### Task 6: Proof of payment

**Files:**
- Modify: `storage.rules`.

  ```
  match /payments/{ownerId}/{fileId} {
    allow get: if request.auth != null && (request.auth.uid == ownerId || request.auth.token.role == 'admin');
    allow list: if false;
    allow create: if request.auth != null && resource == null && request.auth.uid == ownerId
      && fileId.matches('[0-9a-f-]{36}\\.(pdf|jpg|png|webp)')
      && request.resource.contentType in ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
      && request.resource.size < 10 * 1024 * 1024;
    allow update, delete: if false;
  }
  ```

- Create:
  - `src/lib/payment-proof.ts` (browser): `uploadPaymentProof(file: File, uid: string): Promise<{ path: string; name: string }>`. It checks the type and the 10 MB limit before uploading, with plain messages.
  - `src/app/api/account/payments/proof/route.ts`: `POST { kind, id, path, name }`:
    - the caller must own the package, or be the plan's agent;
    - `path` must start with `payments/<caller>/`;
    - the file must exist (Admin Storage `getMetadata`), with the right type and size;
    - in a transaction, the proof is added to `proofs` (`path`, `name`, `uploadedAt`), and the status moves to `proof_uploaded` from `not_paid` or `invoice_sent`;
    - it is recorded in the history (`by`: the lister), `audit_logs` and the admins' e-mail (`paymentAdminEmail` to `alertRecipients()`, with a link to `/console/enquiries`);
    - rate limit: 10 a minute.
  - `src/app/api/console/payments/proof/route.ts`: `GET ?path=` streams the file to a console caller, only for paths under `payments/`, and records a console event ("Opened a proof of payment").
- Test: `tests/storage-rules.test.mjs` (extend):
  - the owner uploads a PDF;
  - another user can't upload or read it;
  - nobody lists the folder;
  - an admin reads it;
  - an 11 MB file, a `.exe` and an overwrite are refused.

- [ ] **Step 1: Write the storage cases.** Run `npx --yes firebase-tools@15.37.0 emulators:exec --config .firebase-e2e-ports.json --only storage --project demo-dynasty-rules "node tests/storage-rules.test.mjs"`. Expected: FAIL. **Then** recreate `%TEMP%\firebase\storage\blobs` if the dev emulators are running (`local-test-emulators` memory).
- [ ] **Step 2: Implement.** Run again; expected: pass.
- [ ] **Step 3: Extend `payments.e2e.mjs`** for the route. Another user's package → 403. A path outside the caller's folder → 400. Success → `proof_uploaded`. Run it; expected: pass.
- [ ] **Step 4: Commit** "Upload proof of payment".

---

### Task 7: What the lister sees

**Files:**
- Create:
  - `src/app/api/account/payments/route.ts`: `GET`, the caller's own scope, the plan cover (agents) and packages (one per listing), each with `coverWords`, item, `endsAt` and proofs.
  - `src/components/payment-panel.tsx`, one panel for a plan or a package:
    - the label and next step;
    - the item ("Sell 90 · R799");
    - the end date;
    - the proofs uploaded;
    - "Upload proof of payment" while a bill is open.
  - `src/app/seller/account/page.tsx`: "Account". It lists each listing's package with its panel, sold or withdrawn ones last.
- Modify:
  - `src/components/listing-detail.tsx`:
    - an `Approved` listing or a payment pause shows the panel at the top, with "Upload proof of payment" as its main action;
    - a private listing's header facts gain "Sell 90 · ends 2 Mar";
    - a listing waiting for room says how many of the plan's listings are live, and that pausing, withdrawing or marking one sold puts this one live.
  - `src/app/seller/portal/page.tsx`: an "Account" link beside "List a home"; a row waiting for payment shows its label.
  - `src/app/agent/profile/page.tsx`: a "Plan and payments" section with the plan's panel and "Live listings: 2 of 3".
  - `src/components/agent-plan-notice.tsx`: when the plan is full, the notice says new approvals wait for room instead of saying they are refused.
  - `src/app/pricing/page.tsx`: a private package's button becomes "List your home" (`/seller/listings/new`), with "You choose the package when you send your listing for review." Agent plans keep "Request this plan".
- Test: browser on the emulators, as `seller@`, `agent@` and a new ordinary account, at 1440 and 375 px, light and dark.

- [ ] **Step 1: Implement** the route, panel and pages.
- [ ] **Step 2: Check in the browser.**
  - A new account lists a home, chooses Rent 30, sends it for review, sees "Not paid yet" and "Waiting for review", uploads a PDF, and sees "Proof of payment received".
  - The admin allows it while clearing; after approval it is live.
  - The agent's profile shows the plan.
  - The console log is clean.
- [ ] **Step 3: Commit** "Payments on the listing, the account page and the agent's profile".

---

### Task 8: Rules changes 1, 2, 8 and 9

**Files:**
- Modify: `firestore.rules`:
  - `mayStartListing()` becomes `signedIn()`. Remove the practitioner `get()` and its comment, and say why: "any signed-in account may build drafts (owner, 15 Dec 2026); going live is the server's decision".
  - The create rule allows only `status == 'Draft'` for non-admins.
  - `ownerStatusAllowed()` allows `request.resource.data.status == 'Draft'`, or an agent or admin keeping a status that isn't `Paused` unchanged.
  - Explicit server-only blocks for `packages`, `invoices`, `counters` and `platform_config` (`allow read, write: if false`), each with one comment line. Today they are denied only by default.
- Test: `tests/firestore-rules.test.mjs`. Cases:
  - an ordinary buyer account creates a `Draft`;
  - nobody non-admin creates `Submitted`;
  - an owner can't set `Submitted`, `Approved` or `Published`, nor write `waitingFor` or `submittedAt`;
  - an agent keeps `Published` through an edit, and moves a `Needs changes` listing to `Draft`;
  - a seller moves `Published` to `Draft`;
  - nobody reads or writes `packages`, `invoices` or `counters` from the browser, the owner included;
  - the mandate-only save still works.

- [ ] **Step 1: Write the cases.** Run the rules tests on the alternate ports. Expected: the new cases FAIL.
- [ ] **Step 2: Change the rules.** Run again; expected: all pass. Run the full e2e set; expected: pass.
- [ ] **Step 3: Commit** "Rules: drafts for everyone; review and going live only through the server".

---

### Task 9: Check, pull request, live (A3a)

- [ ] **Step 1: Run** all CI unit-test files, `npx tsc --noEmit`, `npm run lint`, `npm run build`, the rules tests, the storage rules tests (then recreate the dev blobs folder), and the full e2e set.
- [ ] **Step 2: Browser pass** on the emulators. Run Task 7's walk-through again, plus:
  - the agent at the plan's limit;
  - the developer console's Payments panel at 375 px;
  - dark mode.
- [ ] **Step 3: Fresh review.** A reviewer reads the diff without this plan's conclusions. Fix what it finds and rerun the checks.
- [ ] **Step 4: Update `WORKING_ON.md`** "Recently merged": cover records, the `submit` move, `waitingFor`, `publishCovered`, the rules, and the new mail kinds.
- [ ] **Step 5: Push and open the pull request.**
  - It lists the differences above and the review focus.
  - It says the rules (Firestore and Storage) are deployed only with the owner's OK, after the new version is live.
- [ ] **Step 6: After CI and the owner's OK:**
  1. merge;
  2. confirm the commit at `/api/platform/build`;
  3. run `npm run firebase:deploy:rules` and `npm run firebase:deploy:storage`;
  4. check live public pages.

  The owner checks the signed-in pages.

---

# Part A3b: invoices and dates that run themselves

Branch `DESKTOP-1794DH9/lister-console-a3b`, from `main` once A3a is merged. **Before it ships, the owner enters Dynasty's company name, registration number, address and bank details** in the developer console (Task 10).

### Task 10: Numbered invoices and credit notes

**Files:**
- Create:
  - `src/lib/pdf-lite.ts` (pure): `simplePdf(pages: PdfPage[]): Uint8Array`, where `PdfPage = { texts: { x; y; size; bold?; text }[]; rules: { x1; y1; x2; y2 }[] }`.
    - It produces A4 pages with Helvetica and Helvetica-Bold in WinAnsi encoding. A character outside WinAnsi becomes "?".
    - The xref offsets are exact.
  - `src/lib/invoices.ts` (pure):
    - `invoiceNumber(n) → "INV-00001"` and `creditNoteNumber(n) → "CN-00001"`;
    - `invoiceLayout(invoice, details, vatRegistered): PdfPage[]`. The title is "Invoice", or "Tax invoice" with the VAT number and VAT lines once registered. The layout carries Dynasty's name, registration, address and bank details, the lister's name, the item and its period, the amount, and "Use {number} as the payment reference."
  - `src/lib/server/invoices.ts`:
    - `issueInvoice(kind, id, caller)`: in one transaction, `counters/invoices` +1 and `invoices/{number}` created (owner, item, amount, period, reference, `createdAt`; never updated). The PDF is then saved to Storage at `invoices/{ownerId}/{number}.pdf` (Admin SDK; the rules deny clients), e-mailed to the lister as an attachment, and the bill set to `invoice_sent`;
    - `attachOwnInvoice(kind, id, file, number, amount, reference, caller)`: the admin's own PDF (at most 10 MB), stored the same way with `external: true`; numbers are unique across both kinds;
    - `issueCreditNote(number, note, caller)`: a numbered credit note that cancels a whole invoice; the bill goes back to `not_paid`;
    - `GET /api/account/invoices/[number]` (owner) and `/api/console/payments/invoice/[number]` (console) serve the PDF.
  - `src/app/console/enquiries/invoice-details.tsx`: the form for `platform_config/invoicing`, with company name, registration number, address, bank name, account name, account number, branch code, account type and (shown only once VAT-registered) VAT number. "Send invoice" says "Add Dynasty's invoice details first" until it is filled.
- Modify:
  - `src/lib/server/mail.ts`: `MailMessage.attachments?: { name: string; contentBase64: string }[]`, sent to Brevo as `attachment`;
  - `src/components/payment-panel.tsx`: invoices with download links, and, while a bill is open, the amount, bank details and reference;
  - the drawer: "Send invoice", "Attach our own invoice", "Credit note".
- Test: `tests/invoices.test.mjs` (new, in CI):
  - the PDF starts `%PDF-1.4` and ends `%%EOF`;
  - each xref offset points at `n 0 obj`;
  - "Zoë" is encoded, "淡" becomes "?";
  - the layout has no "VAT" while unregistered;
  - the numbers are padded;
  - in e2e, two invoices issued at once get consecutive numbers, an invoice record can't be issued twice under one number, and a credit note sets the bill to `not_paid`.

- [ ] **Steps:** write the tests (FAIL), implement, run (pass), browser-check a real PDF opened in the browser, commit "Numbered invoices and credit notes".

### Task 11: Dates that run themselves

**Files:**
- Create: `src/lib/server/payment-dates.ts`: `runPaymentDates({ now, maxEmails })`, one nightly step ("Plan and package dates"):
  - **ending soon:** an e-mail 7 days and 1 day before the end, each once (records in `payment_reminders/{kind_id_endsAt_days}`), with an "Extend" link;
  - **overdue past grace:** the cover's listings pause (`pausedBy: "payment"`, `pausedFrom`). For an agent plan, the plan falls back to Discovery and the 3 listings that went live first stay live. E-mail the lister;
  - **clearing deadline passed:** e-mail the admins that morning; pause the next night unless extended or paid;
  - **the admins' daily e-mail:** plans and packages ending in the next 7 days, overdue ones and clearing deadlines (`paymentAdminEmail`), sent only when there is something to list;
  - **`publishCovered`** for every owner with waiting listings, as a backstop.
- Modify:
  - `src/lib/server/nightly.ts`: the step, after `ffc_reminders`;
  - `src/app/api/account/payments/route.ts`: `POST { do: "extend", listingId }` opens an extension bill (`not_paid`; only while the listing is live, and not while another bill is open);
  - `src/components/payment-panel.tsx`: "Extend 30 days for R299", with prices from `extensionFor(audience)`;
  - `src/lib/server/console-listings.ts` and `src/lib/server/moderation-decision.ts`: when a moderator's pause ends, `stopClock` moves the package's end.
- Test: `tests/e2e/payment-dates.e2e.mjs`, with `now` passed in:
  - the 7-day and 1-day e-mails go once each;
  - a package 1 ms short of its grace end stays live, and at the grace end it pauses;
  - a paid package restores the listing to `Published` (or `Under offer`);
  - an agent's lapsed plan keeps the first 3 live;
  - a clearing deadline: admin e-mail, then the pause a night later;
  - a moderator's pause of 3 days moves the end by 3 days;
  - an owner's pause doesn't move it;
  - "Extend" is refused on a draft.
- [ ] **Steps:** write the e2e (FAIL), implement, run (pass), commit "Plan and package dates run by themselves".

### Task 12: Listings that were live before payments

**Files:**
- Create: `src/lib/server/payments-backfill.ts`: `runPaymentsBackfill(now)`, run by the nightly step until done (marker `platform_config/payments_backfill`). It is idempotent:
  - each live listing (`Published` or `Under offer`) whose owner is `private` or `unverified` and that has no package gets a package with `status: "free"`, `item: null`, `startsAt: now`, `endsAt: now + 30 days`, `graceDays: 0`, and the history note "Live before payments began: 30 days to sort out payment";
  - each agent plan stored before A3 with no `endsAt` gets `endsAt: now + 30 days` (grace 7);
  - one e-mail per owner lists their listings and the date;
  - developer, admin and moderator accounts are left alone.
- Modify: `src/components/payment-panel.tsx`: for `item: null`, "Choose a package to stay live after {date}". Choosing one opens a bill (the same `choosePackage`).
- Test: `tests/e2e/payment-dates.e2e.mjs` (extend):
  - a second run changes nothing and sends nothing;
  - a developer's live listing gets no package;
  - day 30 + 1 ms pauses the listing;
  - a package chosen and paid in between keeps it live.
- [ ] **Steps:** test (FAIL), implement, run (pass), commit "30 days for listings live before payments".

### Task 13: Time left carries over once

**Files:**
- Modify:
  - `src/lib/server/listing-status.ts` (`withdraw`): a private listing whose package covers it stores `daysLeftAtWithdraw` and `withdrawnAt` on the package;
  - `src/lib/server/payments.ts` (`choosePackage`, through `submit`): a copy (`copiedFrom`) of a listing withdrawn less than 6 months ago, whose package has days left and no `carriedOver`, gets a `paid` package of those days at R0, with the note "Time left from {title}". The old package is marked `carriedOver: true`, in the same transaction. The wizard shows "{n} days carried over from your withdrawn listing" instead of the package choice.
- Test: `tests/e2e/payment-dates.e2e.mjs` (extend):
  - withdraw with 40 days left, copy, send → 40 days that start on its first day live;
  - a second copy gets nothing;
  - after 6 months, nothing.
- [ ] **Steps:** test (FAIL), implement, run (pass), commit "Time left on a withdrawn listing carries over once".

### Task 14: Check, pull request, live (A3b)

As Task 9, plus:
- one real invoice opened in Chrome and Edge;
- the nightly step run by hand from `/console/maintenance` on the emulators.

Before merging, the owner confirms the invoice details are entered on live. A3b changes no rules beyond A3a's. If a rules change turns out to be needed, it waits for the owner's OK as before.

## Testing notes

- **Run tests on the alternate ports** (`.firebase-e2e-ports.json`) while the dev emulators run.
- **A Storage rules run deletes the dev Storage temp folder.** Recreate `%TEMP%\firebase\storage\blobs` afterwards.
- **To test the private seller's steps, sign up a new ordinary account** on the emulators. `seller@dynasty.test` works too. A developer account is never billed.
- **The live site:** the owner checks the signed-in pages. Live logins are never typed by the builder.
