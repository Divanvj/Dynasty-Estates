# Lister console A1: refined Geist look and quick fixes, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every lister console screen the refined Geist look and fix the small faults the audit found. No new features.

**Architecture:**
- The look is scoped, not global. A `data-console` attribute on the console frames switches dashboard tokens and two type rules in `src/app/globals.css`.
- `src/components/dashboard-ui.tsx` is also used by the admin pages and about 25 public pages. Without `data-console` they stay exactly as they are.
- Period comparisons move into a pure, tested helper (`src/lib/console-figures.ts`). Everything else is wording and props.

**Tech stack:** Next.js 16 (read `node_modules/next/dist/docs/` before writing code, per `AGENTS.md`), React 19 with the React Compiler lint rules, Tailwind v4, Geist via `next/font` (variable, so weight 500 needs no new font file).

**Spec:** `docs/superpowers/specs/2026-12-15-lister-console-design.md`. Sections 6.5, 6.12 and 8 (row A1) are what this plan builds.

## Global constraints

- Wording:
  - sentence case;
  - "e-mail" with a hyphen;
  - no "Intelligence", "curated" or "Experience", no emoji.
- Renames:
  - "Speed to lead" becomes "Reply time";
  - "Contact clicks" becomes "Phone and WhatsApp taps";
  - a private seller's "Seller report" becomes "Listing report".
- In the console, two font weights only: 400 and 500.
- Figures use even-width digits (`tabular-nums`).
- Gold (`--dash-accent`) is used for one highlight per screen at most.
- Gradients appear only on:
  - the greeting card;
  - the main buttons;
  - empty listing-photo placeholders.
- One number format everywhere: `formatNumber` in `src/lib/formatters.ts` ("1,258", as prices already use).
- Admin (`/admin/*`, `/console/*`) and public pages must look exactly as before.
- Lose no feature. Hide or pause no form.
- Buttons are at least 44 px tall on phones (the existing `max-lg:min-h-11` stays). Nothing scrolls sideways at 375 px.
- Follow `COLLABORATION.md`:
  - branch `DESKTOP-1794DH9/lister-console-a1`;
  - one pull request;
  - CI must pass;
  - claims go in the PR description.

## Review focus

1. **Shared kit outside the console.** `/admin`, `/saved`, `/alerts` and `/compare` use the same kit. They must render exactly as before, because they carry no `data-console` (Task 5, step 5).
2. **A previous period that straddles 11 Nov 2026.** It must say "Counting began 11 Nov", never "+1,258". A period that is entirely after 11 Nov with zero before must still show a plain change (Task 1 test).
3. **Dark mode.** The new teal hero gradient must keep the muted hero text at 4.5:1 or better on its darkest stop, and the gold name readable (Task 5, step 4).
4. **Printing the private seller's report.** It must say "Listing report" and "Notes", never "A note from your agent", on screen and in print (Task 3, step 5).
5. **Phones at 375 px.** The lighter weight and the removed capitals must not create sideways scrolling. The 720 px and 760 px tables still scroll inside their own frame (Task 5, step 5).

---

### Task 1: Period comparison and "Counting began"

**Files:**
- Create: `src/lib/console-figures.ts`
- Modify:
  - `src/components/dashboard-ui.tsx` (`Delta`);
  - `src/components/listing-detail.tsx` (drop its own `COUNTING_SINCE`, import it);
  - `src/components/seller-report.tsx` (import from the lib);
  - `src/app/agent/dashboard/page.tsx` (the views, saves and taps `<Delta>`, line 331);
  - `src/app/agency/page.tsx` (the views `<Delta>`, line 178).
- Test: `tests/console-figures.test.mjs`

**Interfaces:**
- Produces:
  - `COUNTING_SINCE: "2026-11-11"`;
  - `type PeriodChange = { kind: "none" } | { kind: "counting"; label: string } | { kind: "same" } | { kind: "change"; up: boolean; text: string }`;
  - `comparePeriods(now: number, before: number, opts?: { unit?: "%" | "count"; beforeStart?: string }): PeriodChange`, where `beforeStart` is the previous period's first day as `YYYY-MM-DD`;
  - `<Delta now before unit? since?>`, where `since` is passed straight through as `beforeStart`.

- [ ] **Step 1: Write the failing test** `tests/console-figures.test.mjs`. It imports from `../src/lib/console-figures.ts`, as `tests/listing-freshness.test.mjs` does.

```js
assert.deepEqual(comparePeriods(0, 0), { kind: "none" });
assert.deepEqual(comparePeriods(1258, 0, { beforeStart: "2026-11-01" }), { kind: "counting", label: "Counting began 11 Nov" });
assert.deepEqual(comparePeriods(40, 10, { beforeStart: "2026-11-10" }), { kind: "counting", label: "Counting began 11 Nov" });
assert.deepEqual(comparePeriods(5, 0, { beforeStart: "2026-11-11" }), { kind: "change", up: true, text: "+5" });
assert.deepEqual(comparePeriods(1258, 0), { kind: "change", up: true, text: "+1,258" });
assert.deepEqual(comparePeriods(7, 7), { kind: "same" });
assert.deepEqual(comparePeriods(118, 100), { kind: "change", up: true, text: "18%" });
assert.deepEqual(comparePeriods(94, 100), { kind: "change", up: false, text: "6%" });
assert.deepEqual(comparePeriods(3, 5, { unit: "count" }), { kind: "change", up: false, text: "−2" });
assert.equal(COUNTING_SINCE, "2026-11-11");
```

- [ ] **Step 2: Run it.**

  Run: `node tests/console-figures.test.mjs`

  Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement `comparePeriods` in `src/lib/console-figures.ts`.**
  - The order of the checks:
    1. both zero → `none`;
    2. `beforeStart < COUNTING_SINCE` → `counting`;
    3. equal → `same`;
    4. `before === 0` or `unit === "count"` → a signed count (`+` or `−`, the minus sign U+2212) through `formatNumber`;
    5. otherwise a rounded percentage.
  - The label's "11 Nov" comes from `COUNTING_SINCE` with a fixed three-letter month table, not `toLocaleDateString`, so server and browser match.

- [ ] **Step 4: Run it.**

  Run: `node tests/console-figures.test.mjs`

  Expected: no output, exit code 0.

- [ ] **Step 5: Make `Delta` render `comparePeriods`.**
  - `counting` → a neutral chip with the label, styled like today's "No change" chip.
  - The other kinds → today's markup.
  - Only figures from `listing_stats` (views, saves, taps) pass `since={range.since}`. `periods()` in `src/lib/dashboard-math.ts` already returns the previous window's first day as `since`.
  - Enquiry counts (agent dashboard line 313, agency lines 165 and 172) pass nothing, because enquiries were recorded before 11 Nov.
  - Admin callers pass nothing and are unchanged.
  - `listing-detail.tsx` and `seller-report.tsx` import `COUNTING_SINCE` from the lib.

- [ ] **Step 6: Typecheck.**

  Run: `npx tsc --noEmit`

  Expected: no errors.

- [ ] **Step 7: Commit**

  ```bash
  git add -- src/lib/console-figures.ts tests/console-figures.test.mjs src/components/dashboard-ui.tsx src/components/listing-detail.tsx src/components/seller-report.tsx src/app/agent/dashboard/page.tsx src/app/agency/page.tsx
  git commit -m "Say when counting began instead of a change against an empty period"
  ```

### Task 2: Counts and one number format

**Files:**
- Modify:
  - `src/lib/formatters.ts` (`countOf`);
  - `src/components/listing-detail.tsx` (around lines 505–507);
  - every `toLocaleString(` and every `String(<number>)` shown as a figure in `src/app/agent/**`, `src/app/agency/**`, `src/app/seller/portal/page.tsx`, `src/components/listing-detail.tsx` and `src/components/seller-report.tsx`.
- Test: `tests/console-wording.test.mjs` (new, extended in Task 3)

**Interfaces:**
- Produces: `countOf(n: number | string, noun: string, plural?: string): string`.
  - `plural` defaults to `noun + "s"`.
  - A number `n` is formatted with `formatNumber`.
  - Existing callers are unchanged ("1 bed", "5 beds").

- [ ] **Step 1: Write the failing test.**

```js
assert.equal(countOf(1, "person", "people"), "1 person");
assert.equal(countOf(3, "person", "people"), "3 people");
assert.equal(countOf(0, "person", "people"), "0 people");
assert.equal(countOf(1258, "view"), "1,258 views");
assert.equal(countOf(1, "bed"), "1 bed");
assert.equal(countOf("2", "bath"), "2 baths");
```

- [ ] **Step 2: Run it.**

  Run: `node tests/console-wording.test.mjs`

  Expected: FAIL, "1 persons" and "1258 views".

- [ ] **Step 3: Implement the `plural` parameter and the `formatNumber` call in `countOf`.**

- [ ] **Step 4: Use them on the console screens.**
  - The buyer-demand rows in `listing-detail.tsx` render `countOf(value, "person", "people")`. The third row reads `${countOf(value, "person", "people")}, at most`.
  - Every figure listed under Files goes through `formatNumber`.

- [ ] **Step 5: Run the tests.**

  Run: `node tests/console-wording.test.mjs && npx tsc --noEmit`

  Expected: exit code 0, no errors.

- [ ] **Step 6: Commit** the files listed under Files, plus the test: "Write counts and figures one way in the console".

### Task 3: Wording, the view line and the private seller's report

**Files:**
- Modify:
  - `src/app/agent/dashboard/page.tsx` (lines 281, 321, 396, 407);
  - `src/components/listing-detail.tsx` (lines 118, 321, 326, 387);
  - `src/components/seller-report.tsx` (lines 184, 228, the title);
  - `src/app/console/listings/listing-drawer.tsx` (line 156, the label only, so staff and listers see one name);
  - `src/app/agent/listings/[id]/report/page.tsx`;
  - `src/app/seller/listings/[id]/report/page.tsx`;
  - `src/lib/console-figures.ts`.
- Test: `tests/console-wording.test.mjs`

**Interfaces:**
- Produces:
  - `VIEW_NOTE` in `src/lib/console-figures.ts`;
  - `SellerReport({ listingId, backHref, kind }: { listingId: string; backHref: string; kind: "agent" | "private" })`.

- [ ] **Step 1: Extend the test.** It reads the files under Files as text and checks:
  - none contains the string literals `Speed to lead` or `Contact clicks`, or the phrase `contact clicks are counted`;
  - `VIEW_NOTE` equals this exact copy, which matches `src/app/api/track/route.ts` (30-minute repeat window, bot list):

  ```js
  "A view is one visit to the listing page. Repeat visits from the same connection within 30 minutes, and known bots, aren't counted."
  ```

  Code keys such as `contactClicks` and `listing_stats` field names stay as they are; only the visible text changes.

- [ ] **Step 2: Run it.**

  Run: `node tests/console-wording.test.mjs`

  Expected: FAIL, it finds "Speed to lead".

- [ ] **Step 3: Change the visible text.**
  - "Reply time" and "Phone and WhatsApp taps".
  - The counting notes read: "Views, saves and phone and WhatsApp taps are counted from {date}."
  - `VIEW_NOTE` goes under the views chart in `listing-detail.tsx` and under the "Performance" card in the agent dashboard, in `text-xs` muted text.

- [ ] **Step 4: Add the private seller's wording.**
  - Add `kind` to `SellerReport`.
  - `"private"` gives the title "Listing report" and the note heading "Notes".
  - `"agent"` keeps "Seller report" and "A note from your agent".
  - The seller route passes `kind="private"` and the agent route `kind="agent"`.
  - In `listing-detail.tsx` the report button reads "Listing report" when `basePath` doesn't start with `/agent` (the same test as `pipeline` on line 69).

- [ ] **Step 5: Print preview.** With the emulators running (`npm run dev:emulators`), sign in as `seller@dynasty.test` and open `/seller/listings/{id}/report`.

  Expected: "Listing report" and "Notes" on screen and in the print preview (Ctrl+P).

- [ ] **Step 6: Run the tests.**

  Run: `node tests/console-wording.test.mjs && npx tsc --noEmit`

  Expected: exit code 0, no errors.

- [ ] **Step 7: Commit:** "Plain names for console figures, and a private seller's own report wording".

### Task 4: Agents return to their own listings after the wizard

**Files:**
- Modify:
  - `src/components/listing-wizard.tsx` (props, lines 355 and 379);
  - `src/app/seller/listings/new/page.tsx` (line 21).

**Interfaces:**
- Produces: `ListingWizard({ edit, doneHref = "/seller/portal" }: { edit?: ListingWizardEdit; doneHref?: string })`.
  - A new listing sends the lister to `doneHref` on save.
  - The back link uses it when not editing.
  - Editing keeps `edit.returnTo`.

- [ ] **Step 1: Add `doneHref`.** `new/page.tsx` passes `practitioner ? "/agent/listings" : "/seller/portal"` (it already works out `practitioner`).

- [ ] **Step 2: Check in the browser.**
  - Sign in as `dev@dynasty.test`, switch to Agent with the Developer pill, start a listing and save a draft.
  - Expected: you land on `/agent/listings`.
  - Switch to Seller and repeat.
  - Expected: `/seller/portal`.

- [ ] **Step 3: Lint and typecheck.**

  Run: `npx eslint src/components/listing-wizard.tsx src/app/seller/listings/new/page.tsx && npx tsc --noEmit`

  Expected: no output.

- [ ] **Step 4: Commit:** "Send agents back to their own listings after the wizard".

### Task 5: The refined Geist look on every console screen

**Files:**
- Modify:
  - `src/app/globals.css` (a new block after the `--dash-*` tokens, about line 370);
  - `src/components/dashboard-ui.tsx` (`primaryButtonClass`, `ListingThumb`);
  - `src/app/agent/agent-shell.tsx`;
  - `src/app/agency/agency-shell.tsx`;
  - `src/app/seller/portal/page.tsx` (the `<main>` on line 95);
  - `src/app/seller/listings/[id]/page.tsx`;
  - `src/app/seller/listings/[id]/report/page.tsx`.
- Not touched: the wizard and the edit page. They are forms with their own look, and A2 and A3 change them.

**Interfaces:**
- Produces:
  - the attribute `data-console` on each console `<main>`;
  - the classes `dash-primary` (main buttons) and `dash-thumb-empty` (empty photo).
  - Later steps (A2 to A10) put new console screens inside these frames and get the look for free.

- [ ] **Step 1: Add the console tokens to `globals.css`.**

```css
/* Lister console, refined Geist (spec 6.12). Only inside [data-console]:
   admin and public pages share these components and keep their look. */
[data-console] {
  --dash-hero: linear-gradient(140deg, #0b4d4e 0%, #07393a 60%, #052a2b 100%);
  --dash-hero-solid: #07393a;
  --dash-hero-muted: #cfe9e3;
}
html.dark [data-console] {
  --dash-hero: linear-gradient(140deg, #0d5f61 0%, #0a3f40 55%, #08292a 100%);
  --dash-hero-solid: #0a3f40;
}
/* Two weights only, and no capitals-with-tracking labels. */
[data-console] :is(.font-semibold, .font-bold) { font-weight: 500; }
[data-console] .uppercase { text-transform: none; letter-spacing: normal; }
[data-console] .dash-primary { background-image: linear-gradient(180deg, rgb(255 255 255 / 0.1), rgb(255 255 255 / 0)); }
[data-console] .dash-thumb-empty { background: linear-gradient(135deg, #0b4d4e, #0f2f30); }
```

  These rules are unlayered on purpose: they must beat the Tailwind utilities, which sit in `@layer utilities`.

- [ ] **Step 2: Add the classes in the kit.**
  - Add `dash-primary` to `primaryButtonClass`.
  - Add `dash-thumb-empty` to `ListingThumb`'s empty `<span>`, which keeps its `[background:var(--dash-hero)]` as the fallback outside the console.

- [ ] **Step 3: Add `data-console` to the frames.** Put it on the `<main>` in the two shells and the three seller pages listed under Files.

- [ ] **Step 4: Check contrast.** Measure with a contrast checker:
  - `#cfe9e3` on `#052a2b` and on `#08292a`;
  - `--dash-accent` on `#0b4d4e`, light and dark.

  Expected: 4.5:1 or better for each. If one fails, change only that token and record the ratio in the CSS comment.

- [ ] **Step 5: Look at every screen** on the emulators (`npm run dev:emulators`, http://localhost:3200), in light and dark, at 1440, 1910 and 375 px wide.
  - **As agent:** `/agent/dashboard`, `/agent/enquiries`, `/agent/listings`, one listing, its report, `/agent/market`, `/agent/profile`, `/agency`, `/agency/team`, `/agency/enquiries`.
  - **As seller:** `/seller/portal`, one listing, its report.
  - **Expected on those screens:**
    - the teal gradient greeting with the gold name;
    - sentence-case labels;
    - no weight above 500 (check in the browser: `[...document.querySelectorAll('[data-console] *')].filter(e => +getComputedStyle(e).fontWeight > 500).length === 0`);
    - nothing wider than the screen at 375 px (`document.documentElement.scrollWidth <= innerWidth`);
    - a clean console log.
  - **Then check the shared kit outside the console:** `/admin`, `/saved` and `/compare`.
    - Expected: unchanged. Labels are still in capitals, headings still 600, and `document.querySelector('[data-console]') === null`.

- [ ] **Step 6: Lint, typecheck, tests.**

  Run: `npx eslint src && npx tsc --noEmit && for t in tests/*.test.mjs; do node "$t" || exit 1; done`

  Expected: all pass. The rules, storage and e2e tests need the emulators and stay with CI.

- [ ] **Step 7: Commit:** "Refined Geist look for the lister console".

### Task 6: Pull request and live check

- [ ] **Step 1: Push and open the pull request.**
  - List the six fixes and the scoped look in the description.
  - State that admin and public pages are unchanged and how that was checked.

- [ ] **Step 2: After CI passes and the owner agrees, merge it** with a merge commit (`gh pr merge N --merge`).

- [ ] **Step 3: Check live.**
  - Confirm `GET https://dynastyestates.co.za/api/platform/build` shows the merge sha.
  - Ask the owner to look at `/agent/dashboard` and `/seller/portal` on desktop and phone with their own sign-in. Live test logins are never typed by the builder.
