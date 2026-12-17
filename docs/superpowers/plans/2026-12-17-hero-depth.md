# Home hero depth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the home hero more depth: a faded shadow corner, a slow zoom you can actually see, faster picture changes, and a softer dissolve between pictures.

**Architecture:** All of it lives in the existing slideshow (`home-hero-slideshow.tsx`) and its CSS (`.hero-slide*`, `.home-hero-cine` in `globals.css`). The timing numbers move into one small module that the component reads and passes to the CSS as custom properties, so the JS clock and the CSS animations can no longer drift apart (today `FADE_MS` and the CSS `2600ms` / `125s` are kept in step by a comment).

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before touching Next APIs), React 19, Tailwind 4, plain CSS keyframes. Unit tests are `tests/*.test.mjs` run by `npm test`.

**Spec:** the owner's message of 17 Dec 2026 (in chat), plus the measured reference, ecrentals.co.za:
- `.hero::after`: `linear-gradient(90deg, rgba(10,10,11,.8), rgba(10,10,11,.45) 34%, rgba(10,10,11,0) 62%)` + top 35% → 0 at 22% + bottom 0 at 74% → .85 at 96% → solid.
- `.hero__img`: `heroZoom 14s cubic-bezier(0.22, 1, 0.36, 1) both`, `scale(1)` → `scale(1.06)`.

## Global Constraints

- Branch `LEADEPC346/hero-depth`; claim the area in `WORKING_ON.md` and push the claim first (`COLLABORATION.md`).
- No `transform` or `filter` on `section#discover` or any ancestor of the search: the search panel's full-screen dialog is `fixed` (comment in `src/app/page.tsx`).
- Reduced motion: no zoom, no parallax, and the first picture stays still: with no Pause button (owner, 17 Dec 2026), that is the way to stop the pictures (WCAG 2.2.2).
- The first picture appears with the page, no fade-in from black; at most three pictures mounted at once.
- Picture layer stays `aria-hidden` and `pointer-events-none`.
- Do not touch the `.hh-*` hero headline styles (claimed by ALET-ELIZE).

## Review Focus

1. **Slow phone connection:** the next picture is not loaded when its turn comes. Expected: the current one stays until the next has decoded; never a dissolve into dark. (Task 2 test step.)
2. **Pause or background tab mid-dissolve:** expected: the dissolve finishes or holds, the zoom holds, and on resume the remaining time continues instead of restarting.
3. **Clicking dots quickly during a dissolve:** expected: no flash of an unmounted picture and no more than three pictures mounted.
4. **Light theme:** the corner shade must not make the light-mode bottom fade look muddy where it meets `var(--background)`.
5. **Reduced motion:** pictures still change every dwell, with a fade only.

---

### Task 1: One source for the hero timing

**Files:**
- Create: `src/lib/hero-timing.ts`
- Create: `tests/hero-timing.test.mjs` (and add its step to the CI workflow beside the other unit tests, as `WORKING_ON.md` asks)
- Modify: `src/components/home-hero-slideshow.tsx` (drop local `DWELL_MS`, `FADE_MS`)
- Modify: `src/app/globals.css` `.hero-slide*` block (~1921–1971)

**Interfaces:**
- Produces: `export const HERO_DWELL_MS = 8_000; export const HERO_FADE_MS = 3_200; export const HERO_ZOOM_MS = HERO_DWELL_MS + 2 * HERO_FADE_MS;` and `heroTimingStyle(): Record<"--hero-fade-ms" | "--hero-zoom-ms", string>` returning e.g. `{ "--hero-fade-ms": "3200ms", "--hero-zoom-ms": "14400ms" }`.

- [ ] **Step 1: Write the failing test** `tests/hero-timing.test.mjs`
  - `HERO_DWELL_MS === 8000`, `HERO_FADE_MS === 3200`, `HERO_ZOOM_MS === 14400` (a picture zooms from the start of its fade-in to the end of its fade-out; ≈ ecrentals' 14 s).
  - `heroTimingStyle()` deep-equals `{ "--hero-fade-ms": "3200ms", "--hero-zoom-ms": "14400ms" }`.
  - Reading `src/app/globals.css`: the `.hero-slide` block contains `var(--hero-fade-ms)` and `var(--hero-zoom-ms)` and no longer contains `2600ms` or `125s`.
- [ ] **Step 2:** `node tests/hero-timing.test.mjs` → fails (module missing).
- [ ] **Step 3: Implement** the module; the slideshow imports the constants and sets `style={heroTimingStyle()}` on `.hero-slides`.
- [ ] **Step 4: CSS.**
  - `.hero-slide[data-state="entering"]`: `animation: hero-dissolve var(--hero-fade-ms, 3200ms) cubic-bezier(0.37, 0, 0.63, 1) both;` (sine in-out: slow start and slow finish, so the change melts in rather than arriving).
  - `.hero-slide:not([data-state="idle"]) .hero-slide__img`: `animation: hero-drift var(--hero-zoom-ms, 14400ms) cubic-bezier(0.25, 0.46, 0.45, 0.94) both;`. Gentler than ecrentals' curve on purpose: theirs is nearly still by the end, and a still picture dissolving under a moving one reads as a jump.
  - `@keyframes hero-drift`: `scale(1)` → `scale(1.06)`. Update the comment that cites the 15 Dec "completely zoomed" note: 1.06 over 14 s ends only 1% tighter than the old 1.05.
- [ ] **Step 5:** `npm test` passes; `npx tsc --noEmit` clean.
- [ ] **Step 6: Commit** "Hero: 8 s pictures, 3.2 s dissolve, visible slow zoom".

### Task 2: Never dissolve into a picture that isn't ready

**Files:** Modify `src/components/home-hero-slideshow.tsx`

**Interfaces:** Consumes `HERO_DWELL_MS`, `HERO_FADE_MS` from Task 1.

- [ ] **Step 1:** Warm the next picture sooner: `requestIdleCallback` timeout 6000 → 1500, Safari fallback 3000 → 1000 ms (with an 8 s dwell the old values leave too little time).
- [ ] **Step 2:** Keep a ref per mounted `<img>` (`imgRefs.current[i]`). When the clock fires, `await img.decode()` on the next picture (catch → treat as ready, so a broken image cannot stall the show forever), then `go(next)`. If the effect was cleaned up meanwhile (pause, unmount), do nothing.
- [ ] **Step 3: Verify (Review Focus 1)** on the emulator site: with `javascript_tool`, right after a change, replace `HTMLImageElement.prototype.decode` by one that resolves after 15 s (no reload); the current picture must still be showing 12 s later and dissolve once the delay ends. A dot click still changes at once (the visitor asked for it).
- [ ] **Step 4: Verify (Review Focus 2, 3)**: pause mid-dissolve → resume; click three dots within one second → count `.hero-slide` elements ≤ 3 via `javascript_tool`.
- [ ] **Step 5: Commit** "Hero: wait for the next picture before dissolving".

### Task 3: Faded shadow corner

**Files:** Modify `src/app/globals.css` `.home-hero-cine` (~1975)

- [ ] **Step 1:** Add two layers above the existing ones (order matters: the first listed is painted on top):
  - corner: `radial-gradient(90% 100% at 0% 100%, rgb(3 9 11 / 0.7) 0%, rgb(3 9 11 / 0.36) 38%, rgb(3 9 11 / 0) 70%)`
  - left edge: `linear-gradient(90deg, rgb(3 9 11 / 0.5) 0%, rgb(3 9 11 / 0.2) 30%, rgb(3 9 11 / 0) 55%)`

  Softer than ecrentals' 0.8 because our search sits in the middle, not on the left, and the picture is the point.
- [ ] **Step 2:** Below `md` (phone crop) scale the left edge down to `0.35 → 0` at 40%.
- [ ] **Step 3: Verify (Review Focus 4)** with screenshots at 1440 and 390 px, light and dark (`resize_window` `colorScheme`), at a bright picture and a dark one; compare with the ecrentals screenshot.
- [ ] **Step 4: Commit** "Hero: faded shadow corner".

### Task 4 (optional, owner picks): more depth

Only the ones the owner chooses. Each is its own commit.

- **4A Scroll parallax:** the picture layer moves at about a third of scroll speed. CSS only: on the `aria-hidden` picture wrapper, `animation: hero-parallax linear both; animation-timeline: view(); animation-range: exit;` with `translateY(0)` → `translateY(18%)`, inside `@supports (animation-timeline: view())` and `prefers-reduced-motion: no-preference`. Not on `section#discover`.
- **4B Lifted search bar:** a wide soft contact shadow under the search pill (`0 30px 60px -20px rgb(3 9 11 / .55)`) and a 1px light top edge, so it floats above the photo.
- **4C Film grain:** a 3–4% opacity SVG noise overlay above the photo, below the gradients.
- ~~**4D Pointer drift (desktop):** the picture layer shifts up to 8 px against the mouse.~~ Built, then dropped by the owner (17 Dec 2026): it clashed with the zoom and felt clunky.
- **4E Entrance:** the For Sale / To Rent switch and search rise 12 px and fade in once on first load.
- ~~**4F Progress dot:** the active dot fills over the 8 s.~~ Built, then the owner removed the dots and Pause pill altogether (17 Dec 2026).

### Task 5: Ship

- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` clean.
- [ ] Final check on the emulator site at 1440, 1024 and 390 px; a short screen recording of one full cycle for the owner.
- [ ] Release the claim with a "Recently merged" line in `WORKING_ON.md`; push; PR; merge on the owner's OK.
