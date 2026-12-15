# Lister console A2: listing controls and one listing score, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every listing gets a "More" menu: Edit, Photos, Copy, Share, Report, Under offer, Sold or let, Pause, Put back and Withdraw. One listing score replaces the three that disagree today.

**Architecture:**
- **Status changes go through the server.** The existing `PUT /api/listings/[id]/status` route takes a `move`, and a pure planner (`planOwnerMove`) decides what each move does.
- **Every pause records who made it** (`pausedBy`). Only the lister's own pause can come back without review.
- **Copying is a new server route.** It copies the photo files with the Admin SDK.
- **Rules close the browser path** to `Paused` and `Archived`. They are deployed only with the owner's OK.
- **One pure score function** feeds the wizard, the lists, the listing page and moderation.

**Tech stack:** Next.js 16 (read `node_modules/next/dist/docs/` before writing code, per `AGENTS.md`), React 19 with the React Compiler lint rules, Firebase Admin SDK on the server, Firestore and Storage rules, Node test scripts, and the emulator e2e runner.

**Spec:** `docs/superpowers/specs/2026-12-15-lister-console-design.md`. This plan builds:
- section 6.7: the "More" menu, pause and withdraw, who paused it, copy, and the listing score;
- section 6.6: the status labels;
- section 7: the pause and archive part of rules change 2;
- section 8: row A2.

**Where this plan differs from the design, for the owner to see:**
- **"Photos and cover"** opens the wizard at its photos step. The photos can already be reordered there, and the first one is the cover. The separate photo screen outside the wizard comes with A8, because until "small edits stay live" exists, a private seller's photo change sends the listing for review either way.
- **"Share link and images"** shares the link only in A2. Shareable images come with the A9 marketing tools.
- **A copy leaves out the show day,** because it is a dated event. Everything else the wizard holds is copied, photos and floor plan included.
- **The "Waiting for payment" label** comes with A3, which adds payment cover. A2 shows `Approved` as "Approved", although no screen sets that status today.
- **Time left on a withdrawn private package carries over once** (owner answer 4). That is A3's, because packages are stored from A3 onwards.

## Global constraints

- **Wording:**
  - plain and in sentence case;
  - "e-mail" with a hyphen;
  - no "Intelligence", "curated" or "Experience", no emoji.
- **No "coming soon".** The menu shows only actions that work today. Invite matching buyers, the show-day board and the live owner report arrive in A9 and are not shown until then.
- **Lose no feature:**
  - "Mark as under offer" and "Back on the market" move into the menu;
  - "Mark as sold" or "Mark as rented" opens from the menu;
  - "Not sold after all" and "Correct the details" stay on a sold listing's page;
  - the report link moves into the menu.
- **Never hide or pause a lister's form.** Anyone can still edit a paused listing.
  - Saving sends it for review, for agents as well as private sellers. This is design sections 6.7 and 7: putting a listing back can never publish an unchecked photo or address.
  - Until A8 tells small edits from big ones, every save of a paused listing counts as big.
  - The wizard says so before saving, and tells an agent the way to skip review: put the listing back on the market first, then edit it.
- **Decision 14 (the paid-package gate) holds until A3.** "Copy as new listing" is offered only to accounts that may start a listing today: a developer account, or an agent whose practitioner record is verified. This is the same test as `mayStartListing()`.
- **Plan limits:** `Paused` doesn't count towards a plan (`LIVE_STATUSES`, `src/lib/agent-plans.ts:18`). "Put back on the market" checks the plan limit, as moderator approval does.
- **Every server-side status change writes an `audit_logs` entry:**
  - fields `actorId`, `actorEmail`, `action`, `resource: "properties/<id>"`, `details`, `createdAt`;
  - it e-mails no one.
- **Rules changes are merged with this work, but `npm run firebase:deploy:rules` runs only after the owner says yes.** Never run `firebase deploy` directly (`docs/DEPLOYMENT.md`).
- **Follow `COLLABORATION.md`:**
  - branch `DESKTOP-1794DH9/lister-console-a2`;
  - one pull request;
  - CI must pass;
  - claims go in the PR description.

## Review focus

1. **Only the lister's own pause comes back without review.** A moderator's or the payment rules' pause is never lifted by "Put back". A legacy `Paused` listing with no `pausedBy` counts as a moderator's pause, because no lister screen ever set `Paused` (Task 3 test).
2. **The 30-day boundary.** Exactly 30 days after the pause, "Put back" goes straight live. One millisecond later, it goes to review. Never live without review after 30 days (Task 3 test).
3. **An agent at their plan limit.** "Put back" is refused with the plan message, never silently over the limit (Task 4 e2e).
4. **Anyone editing a paused listing, agent or private seller.** Saving sends it for review. An agent can't keep it paused through an edit and then put it back unchecked. From the browser, no lister can set `Paused` or `Archived`, write `pausedBy` or `archivedReason`, or change an `Archived` listing (Task 7 rules tests).
5. **A copy starts clean, with an address of its own.**
   - It is a new `Draft` that carries no status history: no moderation note, sale, mandate, show day, pause or withdraw fields.
   - Its public address (`slug`) differs from the original's and survives an edit.
   - The original is unchanged (Task 5 tests).

---

### Task 1: One listing score

**Files:**
- Create: `src/lib/listing-score.ts`
- Modify:
  - `src/lib/seller-listings.ts`: remove `calculateListingQualityScore` (:104-133); write `qualityScore` from `listingScore` in `editableListingFields` (:213, :257); replace `?? 75` at :161; add `hasTrueCost` and `hasBackup` to `SellerListing`.
  - `src/lib/listing-insights.ts`: remove `listingHealth` (:137) and `HEALTH_FIX` (:119-126).
  - `src/components/listing-wizard.tsx`: the score at :300-305; the header "Quality N%" at :388-390; the step 6 breakdown at :900-921; new anchors `id="fix-truecost"` around the deposit, levy and rates fields in step 4, and `id="fix-backup"` around the features grid in step 3.
  - `src/components/listing-detail.tsx`: the "Listing checklist" at :318 and :415-442.
  - `src/app/seller/listings/[id]/edit/page.tsx` (:37, `isHealthKey` becomes `isScoreKey`).
  - `src/lib/moderation.ts` (:135, `?? 80`).
  - `src/app/agent/dashboard/page.tsx` (:502-505).
- Test: `tests/listing-score.test.mjs` (new, added to `.github/workflows/ci.yml`)

**Interfaces:**
- Produces, from `src/lib/listing-score.ts`. It is pure, with no imports apart from `import type`.
  - `type ScoreKey = "photos" | "description" | "size" | "floorplan" | "tour" | "showday" | "truecost" | "backup"`
  - `type ScoreInput = { photoCount: number; descriptionLength: number; floorSizeSqm: number | null; hasFloorPlan: boolean; hasTour: boolean; hasShowDay: boolean; hasTrueCost: boolean; hasBackup: boolean }`
  - `type ScoreItem = { key: ScoreKey; label: string; done: boolean; points: number; tip: string }`
  - `listingScore(input: ScoreInput): { score: number; items: ScoreItem[] }`
    - `score` is the sum of `points` over the items that are done, out of 100.
    - Items come in the order of `SCORE_WEIGHTS`.
  - `SCORE_WEIGHTS: Record<ScoreKey, number>` = photos 25, description 15, truecost 15, size 10, floorplan 10, tour 10, showday 10, backup 5.
  - `SCORE_FIX_STEP: Record<ScoreKey, number>` = photos 5, description 5, size 2, floorplan 5, tour 5, showday 5, truecost 4, backup 3.
  - `isScoreKey(v: string): v is ScoreKey`
  - `BACKUP_FEATURES = ["solar_system", "inverter_battery", "borehole", "water_tanks"]`
  - `scoreInputFromDoc(doc: Record<string, unknown>): ScoreInput`, which reads stored listing fields:
    - `gallery` length, or 1 if only `image` is set;
    - `description`;
    - `floorSizeSqm`;
    - `floorPlanUrl`;
    - `virtualTourUrl`;
    - `onShow`;
    - True Cost: for `listingType === "rent"`, `depositRequired` is non-empty; otherwise `monthlyLevy` and `ratesAndTaxes` are both non-empty;
    - `features` against `BACKUP_FEATURES`.

- [ ] **Step 1: Write the failing test** `tests/listing-score.test.mjs`.

```js
const full = { photoCount: 8, descriptionLength: 300, floorSizeSqm: 180, hasFloorPlan: true, hasTour: true, hasShowDay: true, hasTrueCost: true, hasBackup: true };
assert.equal(listingScore(full).score, 100);
assert.equal(listingScore({ ...full, photoCount: 7 }).score, 75);
assert.equal(listingScore({ ...full, descriptionLength: 299, hasBackup: false }).score, 80);
assert.equal(listingScore({ ...full, floorSizeSqm: null }).score, 90);
assert.deepEqual(listingScore(full).items.map((i) => i.key), ["photos", "description", "truecost", "size", "floorplan", "tour", "showday", "backup"]);
assert.equal(Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0), 100);
// Stored fields: a rental's True Cost is the deposit; a sale's is levy and rates.
assert.equal(scoreInputFromDoc({ listingType: "rent", depositRequired: "R 9,000" }).hasTrueCost, true);
assert.equal(scoreInputFromDoc({ listingType: "sale", monthlyLevy: "R 1,200" }).hasTrueCost, false);
assert.equal(scoreInputFromDoc({ features: ["pool", "borehole"] }).hasBackup, true);
assert.equal(scoreInputFromDoc({ image: "https://x/a.jpg" }).photoCount, 1);
assert.equal(scoreInputFromDoc({ gallery: ["a", "b", "c"] }).photoCount, 3);
assert.equal(isScoreKey("truecost"), true);
assert.equal(isScoreKey("quality"), false);
```

- [ ] **Step 2: Run it.**

  Run: `node tests/listing-score.test.mjs`

  Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement `src/lib/listing-score.ts`.**
  - Labels: "8 or more photos", "A description of 300 characters or more", "Monthly costs (levy and rates, or the deposit)", "Floor size", "Floor plan", "Video or 3D tour", "Show day", "Solar or water backup, if the home has it".
  - Tips: one plain sentence each on why buyers care. The backup tip says to tick it only if the home has it.

- [ ] **Step 4: Run it.**

  Run: `node tests/listing-score.test.mjs`

  Expected: exit code 0.

- [ ] **Step 5: Switch every reader and writer to it.**
  - **Wizard:** builds a `ScoreInput` from its form, with the same rules as `scoreInputFromDoc`, and shows "Listing score N" in the header. Step 6 lists the items, each missing one with a "Fix" button that opens `SCORE_FIX_STEP[key]` and focuses `#fix-<key>`.
  - **`editableListingFields`:** writes `qualityScore: listingScore(...).score`.
  - **`getSellerListings`:** reads `qualityScore`; for a legacy listing without one, it uses `listingScore(scoreInputFromDoc(data)).score`.
  - **`moderation.ts`:** the same fallback, replacing `?? 80`.
  - **Listing page:** the "Listing checklist" becomes "Listing score N". Missing items link to `/seller/listings/{id}/edit?fix=<key>&from=agent|seller`, built as `listing-detail.tsx:110` builds its edit link.
  - **Edit page:** accepts the two new keys through `isScoreKey`.

- [ ] **Step 6: Check.**
  - Run: `npx tsc --noEmit && npx eslint src && node tests/listing-score.test.mjs && node tests/listing-insights.test.mjs`
  - Expected: all pass.
  - Update `tests/listing-insights.test.mjs` where it covered `listingHealth`: move those cases into `listing-score.test.mjs` and keep the rest.
  - Delete "Test 1: Listing Quality Score Logic" from `tests/domain.test.mjs`. It tests its own copy of the old function, not the app's code, and `listing-score.test.mjs` replaces it.
  - Leave the public site's separate rating (`src/lib/property-service.ts:191`) alone. It is not a lister's score.

- [ ] **Step 7: Commit:** "One listing score on every screen".

### Task 2: Plain status labels

**Files:**
- Create: `src/lib/listing-labels.ts`
- Modify:
  - `src/components/listing-detail.tsx:102`;
  - `src/app/agent/listings/page.tsx` (:156, and the filter options at :113);
  - `src/app/seller/portal/page.tsx:157`;
  - `src/app/agent/dashboard/page.tsx` (:497-498);
  - `src/components/listing-wizard.tsx` (:399, the raw "(status)" beside the edit title);
  - `src/lib/listing-review.ts` (`reviewWords`, :21);
  - `src/lib/seller-listings.ts` (`SellerListing` gains `pausedBy?`, `pausedAt?`, `pausedFrom?`, `archivedReason?`, `withdrawnAt?`, mapped in `getSellerListings`).
- Test: `tests/listing-labels.test.mjs` (new, added to CI)

**Interfaces:**
- Consumes: `SellerListing`, with the new fields.
- Produces:
  - `type PausedBy = "owner" | "moderator" | "payment"`
  - `type ArchivedReason = "withdrawn" | "rejected"`
  - `statusView(l: { status: ListingLifecycleStatus; pausedBy?: PausedBy; archivedReason?: ArchivedReason }): { label: string; tone: "late" | "soon" | "neutral" | "good" }`

- [ ] **Step 1: Write the failing test.**

```js
const v = (status, extra = {}) => statusView({ status, ...extra });
assert.deepEqual(v("Published"), { label: "Live", tone: "good" });
assert.deepEqual(v("Submitted"), { label: "Waiting for review", tone: "soon" });
assert.deepEqual(v("Needs changes"), { label: "Sent back", tone: "late" });
assert.deepEqual(v("Under offer"), { label: "Under offer", tone: "soon" });
assert.deepEqual(v("Rented"), { label: "Let", tone: "neutral" });
assert.deepEqual(v("Sold"), { label: "Sold", tone: "neutral" });
assert.deepEqual(v("Draft"), { label: "Draft", tone: "neutral" });
assert.deepEqual(v("Approved"), { label: "Approved", tone: "soon" }); // A3 makes this "Waiting for payment"
assert.deepEqual(v("Paused", { pausedBy: "owner" }), { label: "Paused", tone: "neutral" });
assert.deepEqual(v("Paused", { pausedBy: "moderator" }), { label: "Taken out of search", tone: "late" });
assert.deepEqual(v("Paused"), { label: "Taken out of search", tone: "late" }); // legacy: no lister screen ever paused
assert.deepEqual(v("Paused", { pausedBy: "payment" }), { label: "Paused: payment due", tone: "late" });
assert.deepEqual(v("Archived", { archivedReason: "withdrawn" }), { label: "Withdrawn", tone: "neutral" });
assert.deepEqual(v("Archived", { archivedReason: "rejected" }), { label: "Not approved", tone: "late" });
assert.deepEqual(v("Archived"), { label: "Not approved", tone: "late" }); // legacy archives were staff decisions
```

- [ ] **Step 2: Run it.**

  Run: `node tests/listing-labels.test.mjs`

  Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement `statusView`.** The Paused and Archived rules are as tested above.

- [ ] **Step 4: Use it everywhere a lister sees a status chip** (`AgeChip label={label} tone={tone}`).
  - The agent listings filter shows the same labels over the same stored values.
  - `reviewWords` says "Withdrawn by you" when `archivedReason === "withdrawn"`, and "Paused by you" when `pausedBy === "owner"`. Otherwise it is unchanged.
  - Admin pages keep the raw statuses, because staff work with the stored values.

- [ ] **Step 5: Check.**

  Run: `node tests/listing-labels.test.mjs && npx tsc --noEmit`

  Expected: pass.

- [ ] **Step 6: Commit:** "Plain status labels, telling a lister's pause from a moderator's".

### Task 3: The owner-move planner

**Files:**
- Modify: `src/lib/listing-status.ts`. It replaces `nextMarketStatus` and `MARKET_STATUS_MOVE`; their only callers are the status route and `listing-market-status.tsx`, both changed in Tasks 4 and 6.
- Test: `tests/listing-status.test.mjs`. Rewrite the market-status cases as move cases; keep the rest.
- One field beyond the design: `pausedFrom` remembers whether the listing was live or under offer, so "Put back" restores the right one.

**Interfaces:**
- Produces:
  - `type OwnerMove = "underOffer" | "backOnMarket" | "pause" | "putBack" | "withdraw"`
  - `PUT_BACK_DAYS = 30`
  - `planOwnerMove(l: { status: ListingLifecycleStatus; pausedBy?: PausedBy; pausedAt?: string; pausedFrom?: "Published" | "Under offer" }, move: OwnerMove, nowIso: string): MovePlan`, where:

    ```ts
    type MovePlan =
      | { ok: true; status: ListingLifecycleStatus; set: Record<string, string>; clear: string[]; action: string; checkPlan: boolean }
      | { ok: false; message: string }
    ```

  - `ownerMoves(l, nowIso): OwnerMove[]` lists the moves `planOwnerMove` accepts, for the menu.
  - Labels, for the menu and the route's errors:

    ```ts
    MOVE_LABEL: Record<OwnerMove, string> = {
      underOffer: "Mark as under offer",
      backOnMarket: "Back on the market",
      pause: "Pause",
      putBack: "Put back on the market",
      withdraw: "Withdraw",
    }
    ```

- [ ] **Step 1: Write the failing tests.**

```js
const NOW = "2026-12-15T10:00:00.000Z";
const daysAgo = (d, ms = 0) => new Date(Date.parse(NOW) - d * 86_400_000 - ms).toISOString();
const ok = (l, m) => { const p = planOwnerMove(l, m, NOW); assert.ok(p.ok, `${m} from ${l.status}: ${p.message}`); return p; };
const no = (l, m) => assert.equal(planOwnerMove(l, m, NOW).ok, false, `${m} from ${l.status} must be refused`);

let p = ok({ status: "Published" }, "pause");
assert.equal(p.status, "Paused");
assert.deepEqual(p.set, { pausedBy: "owner", pausedAt: NOW, pausedFrom: "Published" });
assert.equal(p.action, "listing.pause");
assert.equal(ok({ status: "Under offer" }, "pause").set.pausedFrom, "Under offer");
no({ status: "Draft" }, "pause");

p = ok({ status: "Paused", pausedBy: "owner", pausedAt: daysAgo(30), pausedFrom: "Under offer" }, "putBack");
assert.equal(p.status, "Under offer");
assert.deepEqual(p.clear, ["pausedBy", "pausedAt", "pausedFrom"]);
assert.equal(p.checkPlan, true);
p = ok({ status: "Paused", pausedBy: "owner", pausedAt: daysAgo(30, 1), pausedFrom: "Published" }, "putBack");
assert.equal(p.status, "Submitted");
assert.equal(p.action, "listing.putBackForReview");
assert.equal(p.checkPlan, false);
no({ status: "Paused", pausedBy: "moderator", pausedAt: daysAgo(1) }, "putBack");
no({ status: "Paused", pausedBy: "payment", pausedAt: daysAgo(1) }, "putBack");
no({ status: "Paused" }, "putBack"); // legacy pause = a moderator's

for (const s of ["Draft", "Submitted", "Needs changes", "Approved", "Published", "Under offer", "Paused"]) {
  p = ok({ status: s, pausedBy: "moderator" }, "withdraw");
  assert.equal(p.status, "Archived");
  assert.deepEqual(p.set, { archivedReason: "withdrawn", withdrawnAt: NOW });
  assert.deepEqual(p.clear, ["pausedBy", "pausedAt", "pausedFrom"]);
}
for (const s of ["Sold", "Rented", "Archived"]) no({ status: s }, "withdraw");

assert.equal(ok({ status: "Published" }, "underOffer").status, "Under offer");
assert.equal(ok({ status: "Under offer" }, "backOnMarket").status, "Published");
no({ status: "Paused", pausedBy: "owner", pausedAt: NOW }, "underOffer");

assert.deepEqual(ownerMoves({ status: "Published" }, NOW), ["underOffer", "pause", "withdraw"]);
assert.deepEqual(ownerMoves({ status: "Paused", pausedBy: "owner", pausedAt: NOW, pausedFrom: "Published" }, NOW), ["putBack", "withdraw"]);
assert.deepEqual(ownerMoves({ status: "Paused" }, NOW), ["withdraw"]);
assert.deepEqual(ownerMoves({ status: "Sold" }, NOW), []);
```

- [ ] **Step 2: Run it.**

  Run: `node tests/listing-status.test.mjs`

  Expected: FAIL, `planOwnerMove` is not exported.

- [ ] **Step 3: Implement `planOwnerMove` and `ownerMoves`.**
  - A refused put-back gives one of these messages:
    - moderator, or no `pausedBy`: "Dynasty's moderators took this listing out of search. Fix what their note asks and save it; it goes back once approved."
    - payment: "This listing is paused until its payment is recorded."
  - Other refusals say which status the move needs, for example "Only a live listing can be paused."

- [ ] **Step 4: Run it.**

  Run: `node tests/listing-status.test.mjs`

  Expected: exit code 0.

- [ ] **Step 5: Commit:** "Plan pause, put back and withdraw as pure owner moves".

### Task 4: The status route takes moves; staff pauses and rejections are recorded

**Files:**
- Modify:
  - `src/app/api/listings/[id]/status/route.ts`: the body is `{ move: OwnerMove }`; anything else is a 400.
  - `src/lib/server/listing-status.ts`: `setMarketStatus` becomes `applyOwnerMove`.
  - `src/lib/server/moderation-decision.ts`:
    - a Rejected decision adds `archivedReason: "rejected"`;
    - every decision deletes `pausedBy`, `pausedAt` and `pausedFrom`. A paused listing that was edited reaches review still carrying them, because the browser can't remove them (Task 7).
  - `src/lib/server/console-listings.ts` (`actOnListing`, :136-161):
    - pause adds `pausedBy: "moderator"` and `pausedAt`;
    - archive adds `archivedReason: "rejected"`;
    - any action whose target status isn't `Paused` deletes `pausedBy`, `pausedAt` and `pausedFrom`;
    - `restoreDraft` deletes `archivedReason`.
  - `src/app/admin/audit/page.tsx` (`ACTION_LABEL`): add `listing.pause`, `listing.putBack`, `listing.putBackForReview`, `listing.withdraw`, `listing.copy`, `listing.archive` and `listing.restoreDraft`.
- Test: `tests/e2e/listing-controls.e2e.mjs` (new; follow `tests/e2e/listing-demand.e2e.mjs`)

**Interfaces:**
- Consumes: `planOwnerMove` (Task 3); `saleCaller` and `ownListing` (`src/lib/server/sales.ts:43`, `:94`); `planScopeFor`, `liveCountFor` and `approvalRefusal`, used as `decideListing` uses them (`src/lib/server/moderation-decision.ts:49-56`).
- Produces: `applyOwnerMove(caller: Caller, id: string, move: OwnerMove): Promise<{ status: ListingLifecycleStatus }>`. It throws `SaleError` with:
  - 409 when the planner refuses;
  - 409 with the plan refusal text when `checkPlan` and the owner is over the limit.

- [ ] **Step 1: Write the failing e2e test.** Seed listings and sign in as in `listing-demand.e2e.mjs`, then assert:
  - **Pause:** "pause" on a Published listing gives 200 and `{ status: "Paused" }`. The stored doc has `pausedBy` "owner", a `pausedAt` string and `pausedFrom` "Published", and an `audit_logs` doc has `action` "listing.pause".
  - **Put back:** right after the pause, "putBack" gives 200 `{ status: "Published" }`, and the pause fields are gone.
  - **Over the limit:** an agent with no plan record is on Discovery, which allows 3 live listings (see `tests/e2e/console-listings.e2e.mjs:18-34`, seeded the same way). With 3 live listings, "putBack" of a fourth, owner-paused listing gives 409 with the plan message, and the listing stays `Paused`.
  - **A decision clears the pause:** a `Submitted` listing that still carries `pausedBy` "owner" loses `pausedBy`, `pausedAt` and `pausedFrom` once `decideListing` approves it.
  - **A moderator's pause:** a listing seeded `Paused` with `pausedBy` "moderator" gives 409 on "putBack".
  - **Withdraw:** "withdraw" gives 200 `{ status: "Archived" }` with `archivedReason` "withdrawn".
  - **Someone else's listing:** another seller's id gives 403.
  - **No move:** a body of `{ status: "Paused" }` gives 400.

- [ ] **Step 2: Run it.**

  Run: `E2E_ONLY=listing-controls npm run test:e2e`

  Expected: FAIL. The route still wants `status`.

- [ ] **Step 3: Implement `applyOwnerMove`.**
  - It runs in one transaction: read, `ownListing`, `planOwnerMove`, then `tx.update` with `status`, the `set` fields, `FieldValue.delete()` for each field in `clear`, and `updatedAt`.
  - When `checkPlan` is set, it does the plan check before the transaction, as `decideListing` does.
  - It writes the audit entry with `action` from the plan and `details: "<from> → <to>"`.

- [ ] **Step 4: Run it.**

  Run: `E2E_ONLY=listing-controls npm run test:e2e && npm run test:e2e`

  Expected: all e2e files pass, including the existing moderation and console ones.

- [ ] **Step 5: Commit:** "Pause, put back and withdraw through the server; record who paused or rejected".

### Task 5: Copy as new listing

**Files:**
- Create:
  - `src/app/api/listings/[id]/copy/route.ts` (`POST`);
  - `src/lib/server/listing-copy.ts`;
  - `src/lib/listing-copy.ts`, which is pure;
  - `src/lib/storage-urls.ts`, which is pure.
- Modify:
  - `src/lib/seller-listings.ts`:
    - its private `storagePathFromUrl` (:348) and the one in `src/lib/server/storage-cleanup.ts` (:37) are replaced by `storagePathFromDownloadUrl` from `storage-urls.ts`, so there is one copy instead of two;
    - `updateSellerListing` (:453) leaves `slug` out of the update when the title is unchanged, so a copy keeps its own address through edits. Changing the title still changes the address, as today.
  - `src/lib/photo-intake.ts`: `findExistingDuplicate(hash, ownerId?)` ignores fingerprints whose `ownerId` equals `ownerId`. The uploader (`src/components/listing-photo-uploader.tsx:121`) passes the signed-in uid.
  - `src/lib/property-data.ts` (`getPropertyBySlug`, :515): an exact `id` match wins over a `slug` match. Then a listing in `ACTIVE_CATALOGUE_STATUSES` wins over a sold or let one with the same address. Today the first match wins, so two live listings with the same title share one public address; a copy would make that common.
- Test:
  - `tests/listing-copy.test.mjs` (new, added to CI);
  - `tests/e2e/listing-controls.e2e.mjs`, extended.

**Interfaces:**
- Produces, from `src/lib/storage-urls.ts`:
  - `storagePathFromDownloadUrl(url: unknown): string`, the decoded path after `/o/` in a Firebase download URL, or `""`. This is what both old copies returned, so their callers are unchanged;
  - `downloadUrlFor(bucket: string, path: string, token: string): string`.
- Produces, from `src/lib/listing-copy.ts`:
  - `COPY_FIELDS`, the wizard's fields: `title`, `location`, `suburb`, `city`, `province`, `price`, `listingType`, `leaseTerm`, `depositRequired`, `furnishedStatus`, `monthlyLevy`, `ratesAndTaxes`, `type`, `category`, `tag`, `beds`, `baths`, `parking`, `erfSizeSqm`, `floorSizeSqm`, `area`, `features`, `description`, `virtualTourUrl`, `propertyId`, `agentId`.
  - `copyFields(doc: Record<string, unknown>): Record<string, unknown>`, which keeps only `COPY_FIELDS` that are present.
  - `copySlug(slug: string | undefined, sourceId: string, newId: string): string`, which returns `${slug || sourceId}-${newId.slice(0, 5).toLowerCase()}`.
- Produces, from the server:
  - `copyListing(caller: Caller, id: string): Promise<{ id: string }>`;
  - the route returns `{ id }` (201), and a `SaleError` code otherwise.

- [ ] **Step 1: Write the failing pure test** `tests/listing-copy.test.mjs`, importing both pure modules.

```js
const url = "https://firebasestorage.googleapis.com/v0/b/dynasty-estates.firebasestorage.app/o/listing-photos%2Fu1%2Fabc.jpg?alt=media&token=t1";
assert.equal(storagePathFromDownloadUrl(url), "listing-photos/u1/abc.jpg");
assert.equal(storagePathFromDownloadUrl("https://example.com/a.jpg"), "");
assert.equal(storagePathFromDownloadUrl(undefined), "");
assert.equal(downloadUrlFor("b", "listing-photos/u1/x.jpg", "tok"), "https://firebasestorage.googleapis.com/v0/b/b/o/listing-photos%2Fu1%2Fx.jpg?alt=media&token=tok");
assert.equal(storagePathFromDownloadUrl(downloadUrlFor("b", "floor-plans/u1/p.pdf", "t")), "floor-plans/u1/p.pdf");

const src = { title: "Garden cottage", price: "R 1 150 000", features: ["pool"], propertyId: "phys1", status: "Published", sale: { price: 1 }, onShow: { isoDate: "2026-12-20" }, moderationFeedback: "x", pausedBy: "owner", archivedReason: "withdrawn", ownerEmail: "a@b", example: true, slug: "garden-cottage", image: "u", gallery: ["u"] };
assert.deepEqual(copyFields(src), { title: "Garden cottage", price: "R 1 150 000", features: ["pool"], propertyId: "phys1" });
assert.equal(copySlug("garden-cottage", "old1", "AbCdEf123"), "garden-cottage-abcde");
assert.equal(copySlug(undefined, "old1", "XyZ12"), "old1-xyz12");
```

- [ ] **Step 2: Run it and watch it fail, implement both pure modules, then run it again.**
  - Run: `node tests/listing-copy.test.mjs`
  - Expected: FAIL first, then exit code 0.
  - Switch `seller-listings.ts` (:374, :433-434) and `storage-cleanup.ts` (:74) to `storagePathFromDownloadUrl`, and delete the two old copies.

- [ ] **Step 3: Extend the e2e test.** Seed a Published listing with no photos, a `sale`, a mandate, `onShow`, `moderationFeedback`, `publishedAt`, `pausedBy` and a `slug`. Then assert:
  - **The owner's copy:** POST as a verified agent who owns it gives 201 `{ id }`. The new doc has:
    - `status` "Draft", the same `ownerId` and `propertyId`, and the same title, price, description and features;
    - a `slug` different from the original's;
    - none of `sale`, mandate fields, `onShow`, `moderationFeedback`, `moderatedBy`, `publishedAt`, the pause fields, `archivedReason` or `withdrawnAt`;
    - a fresh `createdAt`.
  - **The original** is unchanged.
  - **An `audit_logs` doc** has `action` "listing.copy".
  - **A private seller without the developer claim** gets 403 with the decision-14 message: "Copying a listing opens once your package is paid. Online payment is on its way."
  - **An agent whose practitioner record isn't verified** gets 403: "Copying a listing opens once your practitioner record is verified."
  - **Another owner's listing** gives 403.

- [ ] **Step 4: Run it.**

  Run: `E2E_ONLY=listing-controls npm run test:e2e`

  Expected: FAIL. The route doesn't exist yet.

- [ ] **Step 5: Implement `copyListing`.**
  - **Allowed:** `ownListing` passes, and the caller has the `developer` claim, or role `agent` with `practitioners/{uid}.status === "verified"`. This mirrors `mayStartListing()`, `firestore.rules:100-104`.
  - **The new document:** `copyFields(source)` plus:
    - `ownerId`;
    - `status: "Draft"`;
    - `slug: copySlug(...)`;
    - `createdAt` and `updatedAt`;
    - `qualityScore` recomputed with `listingScore(scoreInputFromDoc(...))`.
  - **Photos and the floor plan:**
    - copy each file to `listing-photos/{ownerId}/{newUuid}.jpg` (or `floor-plans/{ownerId}/{newUuid}.{ext}` for the floor plan) with the Admin SDK bucket that `src/lib/server/storage-cleanup.ts` uses;
    - set metadata `firebaseStorageDownloadTokens` to a new uuid;
    - store `downloadUrlFor(...)` in `image`, `gallery` and `floorPlanUrl`, in the original's order;
    - copy each `photoChecks` entry with its `url` changed to the new URL;
    - write a `photo_fingerprints/{newUuid}` doc for each photo, with the original's `hash` and `bands` and the new `listingId`.
  - **One batch:** the new `properties` doc, the fingerprints and the audit entry.
  - **A photo that fails to copy is left out of the copy.** It is not fatal; the copy opens in the wizard, where photos can be added.

- [ ] **Step 6: Run the tests.**

  Run: `E2E_ONLY=listing-controls npm run test:e2e && node tests/listing-copy.test.mjs && npx tsc --noEmit`

  Expected: pass.

- [ ] **Step 7: Check it in the browser.** On the emulators (`npm run dev:emulators` runs Storage too), copy a seeded listing that has photos, as `agent@dynasty.test`.
  - Expected: the copy opens in the wizard with every photo and the cover in place, and the original's photos are untouched.
  - Add one more photo that is already on the original. It is accepted, because it is the owner's own.
  - Save the copy, change its description and save again. Its address still ends in its own suffix.

- [ ] **Step 8: Commit:** "Copy a listing as a new draft, photos included".

### Task 6: The "More" menu

**Files:**
- Create: `src/components/listing-actions-menu.tsx`
- Modify:
  - `src/components/listing-detail.tsx` (header, :100-133): **Edit** stays a button, and **More** sits next to it. The report link and `ListingMarketStatus` move into the menu.
  - `src/components/listing-sale.tsx`: optional controlled props `formOpen?: boolean; onFormOpenChange?: (open: boolean) => void`. When they are given, it renders no "Mark as sold" button of its own.
  - `src/app/agent/listings/page.tsx` (rows, :176-185) and `src/app/seller/portal/page.tsx` (rows, :158-179): a "⋯" per row with the same menu. The existing links stay.
- Delete: `src/components/listing-market-status.tsx`. Its moves are in the menu now.

**Interfaces:**
- Consumes:
  - `ownerMoves`, `MOVE_LABEL` and `OwnerMove` (Task 3);
  - `statusView` (Task 2);
  - `accountApi` (`src/lib/account-api.ts:8`);
  - `ConfirmDialog` (`src/components/dashboard-ui.tsx`);
  - the share behaviour of `src/components/property-share-button.tsx` (`navigator.share`, falling back to the clipboard);
  - `useIsDeveloperAccount()` and `useUserRole()` (`src/lib/use-user-role.ts:111`, `:179`).
- Produces: `ListingActionsMenu({ listing, basePath, onChanged, onMarkSold }: { listing: SellerListing; basePath: "/agent/listings" | "/seller/listings"; onChanged: () => void; onMarkSold?: () => void })`.

- [ ] **Step 1: Build the menu.** It is a native `<details>` or `<button aria-haspopup="menu">` popover, keyboard reachable, and closes on Escape and on an outside click. Its groups:
  - **Listing:**
    - Edit details: the edit link, as today.
    - Photos and cover: the edit link with `fix=photos`, which opens the wizard's photos step (see "Where this plan differs from the design").
    - Copy as new listing: shown when `useIsDeveloperAccount()` is true or `useUserRole().role === "Agent"`. It sends `POST` to the copy route, then goes to `/seller/listings/{id}/edit?from=agent|seller`. A refusal shows the route's message: unverified agents see theirs.
  - **Market it:**
    - Share link: only for a public listing.
    - Seller report or Listing report: the same wording as A1.
  - **Status:** each item in `ownerMoves(listing, now)` with its `MOVE_LABEL`, plus "Mark as sold" or "Mark as rented" (`onMarkSold`) when the listing is live. "Withdraw" is last and in `text-[var(--dash-down)]`.
- [ ] **Step 2: Add the confirmations.**
  - Every move except under offer and back on market asks first, through `ConfirmDialog`.
  - **Pause:** "Pause this listing? It leaves search at once. Its figures are kept, and it doesn't count towards your plan. Put it back within 30 days and it goes straight back; after that it's checked again first."
  - **Withdraw, agents:** "Withdraw this listing? It comes off Dynasty and can't be put back. You can copy it as a new listing later."
  - **Withdraw, private sellers:** "Withdraw this listing? It comes off Dynasty and can't be put back. Pause it instead if you may want it back."
  - **Errors:** a refused move shows the route's `error` text in `errorBoxClass` under the header.
- [ ] **Step 3: Lint and typecheck.**

  Run: `npx eslint src && npx tsc --noEmit`

  Expected: no new problems. The 5 warnings already on `main` in `expandable-search-panel.tsx` remain.

- [ ] **Step 4: Check in the browser** on the emulators, at 1440 and 375 px, light and dark.
  - **As `agent@`:**
    - pause a live listing: the chip reads "Paused", it is gone from `/search`, and it no longer counts in the plan notice;
    - put it back: the chip reads "Live";
    - mark under offer, then back on the market;
    - open "Mark as sold" from the menu and cancel;
    - copy a listing;
    - withdraw a draft: the chip reads "Withdrawn", and there is no Edit button;
    - pause a listing, open Edit: the wizard says saving sends it for review, and how to skip that (Task 7).
  - **As `seller@`:**
    - there is no Copy item;
    - pause and put back;
    - the listing sent back for changes has "Withdraw" but no "Pause".
  - **Keyboard:** Tab reaches the menu, Enter opens it, Escape closes it.
  - **At 375 px:** the menu fits inside the screen.

- [ ] **Step 5: Commit:** "A More menu on every listing: edit, copy, share, report, status moves".

### Task 7: Rules close the browser path to Paused and Archived

**Files:**
- Modify:
  - `firestore.rules`: `ownerStatusAllowed()` (:136-139), `ownerProtectedFields()` (:90-92), and the owner branch of the `properties` update rule (:140-144).
  - `tests/firestore-rules.test.mjs`, around :237-270.
  - `src/components/listing-wizard.tsx`:
    - `saveStatus` (:196) is `"Submitted"` when `edit.loaded.status === "Paused"`, for agents too;
    - step 6 shows a note above the save buttons on a paused listing: "Saving sends this listing for review. It goes back on the market once approved."
    - agents also read: "To skip review, put it back on the market first, then edit it."

**Interfaces:** none. The rules change matches spec section 7, item 2, the pause and archive part. `Submitted` stays settable from the browser until A3.

- [ ] **Step 1: Write the failing rule cases**, with the file's `check()` and the existing users and seeds:

```js
await check("seller may not pause from the browser", false, () => updateDoc(doc(seller, "properties/sellerPub"), { status: "Paused" }));
await check("seller may not archive from the browser", false, () => updateDoc(doc(seller, "properties/sellerPub"), { status: "Archived" }));
await check("agent may not pause from the browser", false, () => updateDoc(doc(agent, "properties/agentPub"), { status: "Paused" }));
await check("seller may not forge pausedBy", false, () => updateDoc(doc(seller, "properties/sellerPaused"), { pausedBy: "owner" }));
await check("seller may not set archivedReason", false, () => updateDoc(doc(seller, "properties/sellerPub"), { archivedReason: "withdrawn" }));
await check("seller editing a paused listing must send it for review", false, () => updateDoc(doc(seller, "properties/sellerPaused"), { title: "New" }));
await check("seller may edit a paused listing and send it for review", true, () => updateDoc(doc(seller, "properties/sellerPaused"), { title: "New", status: "Submitted" }));
await check("agent may not edit a paused listing and keep it paused", false, () => updateDoc(doc(agent, "properties/agentPaused"), { title: "New" }));
await check("agent may edit a paused listing and send it for review", true, () => updateDoc(doc(agent, "properties/agentPaused"), { title: "New", status: "Submitted" }));
await check("agent may still edit a live listing and keep it live", true, () => updateDoc(doc(agent, "properties/agentPub"), { title: "New" }));
await check("nobody but staff changes an archived listing", false, () => updateDoc(doc(seller, "properties/sellerArchived"), { status: "Submitted" }));
await check("admin may still set any status", true, () => updateDoc(doc(admin, "properties/sellerPub"), { status: "Paused" }));
```

  Seed `sellerPaused` (`Paused`, `pausedBy` "moderator"), `agentPaused` and `sellerArchived` next to the existing seeds (:150-154). Flip any existing case that expected an owner to set `Paused` or `Archived`.

- [ ] **Step 2: Run the rule tests.**

  Run: `npm run test:rules`

  Expected: FAIL on the new cases.

- [ ] **Step 3: Change the rules.**
  - `ownerStatusAllowed()` returns `status in ['Draft', 'Submitted'] || (isAgentOrAdmin() && status == resource.data.status && resource.data.status != 'Paused')`. The rule tests check that agents keep their live edits.
  - `ownerProtectedFields()` adds `'pausedBy', 'pausedAt', 'pausedFrom', 'archivedReason', 'withdrawnAt'`.
  - The owner branch requires `resource.data.status != 'Archived'`.

- [ ] **Step 4: Run all rule and storage tests.**

  Run: `npm run test:rules && npm run test:storage-rules`

  Expected: all pass.

- [ ] **Step 5: Check the wizard on the emulators.**
  - As `agent@` and as `seller@`: pause a live listing, edit its description and save. The chip reads "Waiting for review", with no permission error.
  - As `seller@`: edit "Cottage needing changes", which is sent back, and save. This still works as before.

- [ ] **Step 6: Commit:** "Rules: listers pause and withdraw only through the server; a paused listing's edits go for review".

### Task 8: Check, pull request, live

- [ ] **Step 1: Run every check.**

  Run: `npx tsc --noEmit && npx eslint src && for t in tests/*.test.mjs; do case "$t" in *rules*) continue;; esac; node "$t" || exit 1; done && npm run test:e2e && npm run test:rules`

  Expected: all pass.

- [ ] **Step 2: Fresh review.** A fresh reviewer reads the whole branch against this plan and the spec. Fix what it finds.

- [ ] **Step 3: Open the pull request.**
  - List the moves, the score, the labels and the rules change.
  - Say plainly: **the rules change is not live until the owner approves `npm run firebase:deploy:rules`.**
  - Until then, the server route works, but the old rules still let a browser set `Paused` and `Archived` directly.

- [ ] **Step 4: Merge after CI and the owner's OK.**
  - Confirm `GET https://dynastyestates.co.za/api/platform/build` shows the merge sha.
  - Then ask the owner whether to deploy the rules: `npm run firebase:deploy:rules`, from `main`, which runs the rule tests first.
