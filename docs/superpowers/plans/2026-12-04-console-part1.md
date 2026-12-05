# Console overhaul, part 1 — shell, kit, dashboard — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every console page in the Aurora Glass look, a health-first dashboard on real data, developers-only access, and Deploys on App Hosting.

**Architecture:** Restyle the shared console kit (`src/app/console/_components/ui.tsx`) and shell, so all 11 pages change look without per-page rewrites; add Aurora chart components drawn in SVG from pure, tested maths; add two server endpoints (`health-summary`, `dashboard`) that read only real sources; rebuild `/console` on them.

**Tech Stack:** Next.js 16 App Router (read `node_modules/next/dist/docs/` before code), React 19, Tailwind 4, `next/font/google`, firebase-admin, Google Cloud Monitoring / App Hosting / Firestore Admin REST APIs via `googleApi()`.

**Spec:** `docs/superpowers/specs/2026-12-04-console-aurora-design.md` (part 1 = "Delivery order" item 1).

## Global Constraints

- No new npm dependencies. Charts are hand-made SVG.
- Fonts: Sora (headings/figures), Plus Jakarta Sans (UI/body), JetBrains Mono (SHAs/IDs), via `next/font/google` in `src/app/console/layout.tsx` only.
- Colours exactly as the spec's "The look" section; body text ≥ 4.5:1 on every panel; status never by colour alone.
- Every animation stops under `prefers-reduced-motion: reduce`. No animated `filter: blur()`.
- No invented numbers: a source that fails or is not connected renders the kit's "not connected"/unknown state with what connecting needs.
- No message text or contact details from enquiries/applications/support in the console.
- Kit component names and props stay the same (pages keep compiling unchanged).
- Branch `LEADEPC346/console-part1`; claim already in `WORKING_ON.md`; checks before PR: `npx tsc --noEmit`, `npx eslint src`, every CI unit suite, `npm run build`.

## Review Focus

1. **A data source is down or forbidden** (Monitoring 403, App Hosting API error, no backups yet): the panel shows "not connected"/"unknown" with the reason, never a zero or 100%. Tests: `health-strip` cases for `unknown` items.
2. **An admin (not developer) opens /console**: refused by the server (403) and the shell shows the "developer accounts only" gate. Test: `console-access` cases.
3. **Uptime with under 7 days of data**: gauge shows the ratio so far and "collecting since <date>". Test: `health-strip` `uptimeLabel`.
4. **Reduced motion**: no animation runs. Checked in the browser with emulation.
5. **Phone width (375px)**: sidebar is a drawer, panels stack, no sideways scroll. Checked in the browser.

---

### Task 0: Cloud set-up — uptime check, alert, IAM (owner approved the design, which lists these)

**Files:** none in git; commands recorded in `docs/DEPLOYMENT.md` § 0 (Task 9).

- [ ] **Step 1:** Grant `roles/monitoring.viewer`, `roles/firebaseapphosting.viewer` and `roles/datastore.viewer` to both `firebase-app-hosting-compute@dynasty-estates.iam.gserviceaccount.com` (live) and the Admin SDK key's account `firebase-adminsdk-fbsvc@dynasty-estates.iam.gserviceaccount.com` (local dev), via Resource Manager `setIamPolicy` (read-modify-write with etag).
- [ ] **Step 2:** Create a Monitoring e-mail notification channel for `info@dynastyestates.co.za`, an HTTPS uptime check `dynastyestates-home` (GET `/`, port 443, every 300s, regions USA, EUROPE, ASIA_PACIFIC, timeout 10s, content match none), and an alert policy "Site down" on `monitoring.googleapis.com/uptime_check/check_passed` for that check, failing for 300s, notifying the channel.
- [ ] **Step 3:** Verify: list the check (state), list the policy (enabled), and with the Admin SDK key read one `check_passed` time series. Expected: data appears within ~10 minutes.

### Task 1: Pure helpers with tests

**Files:**
- Create: `src/lib/console-access.ts`, `src/lib/chart-math.ts`, `src/lib/health-strip.ts`, `src/lib/enquiry-metrics.ts`
- Test: `tests/console-part1.test.mjs` (added to `.github/workflows/ci.yml`)

**Interfaces (produced):**
- `consoleRoleFor(claims: { role?: unknown; developer?: unknown }): "developer" | null` — developer only (`developer === true` or `role === "developer"`).
- `scalePoints(values: number[], w: number, h: number, pad?: number): Array<[number, number]>`; `smoothPath(points): string` (cubic midpoint curve); `ringDash(pct: number, r: number): { circumference: number; offset: number }` (pct clamped 0–100).
- `type HealthState = "ok" | "warning" | "error" | "unknown"`; `type HealthItem = { id: string; label: string; state: HealthState; detail: string; href?: string }`; `summarise(items: HealthItem[]): { state: HealthState; problems: HealthItem[] }` (worst state wins: error > warning > unknown > ok; problems = non-ok in that order); `goLiveShare(checks: Array<{ state: string }>): number | null` (ok / total × 100, rounded; null when no checks); `uptimeLabel(ratio: number | null, since: string | null, now: number): string`.
- `stageCounts(docs: Array<{ status?: string }>): Record<string, number>` (missing status = "new"); `avgFirstReplyHours(docs: Array<{ createdAt: number | null; firstRespondedAt: number | null }>): number | null`; `needsReply(docs: Array<{ status?: string; createdAt: number | null }>, now: number, hours?: number): number`; `dailyCounts(times: number[], days: number, now: number): number[]` (SAST days, oldest first, length = days).

- [ ] **Step 1: Write the failing tests** — `tests/console-part1.test.mjs` asserts at least:
  - `consoleRoleFor({role:"developer"})==="developer"`, `({role:"admin",developer:true})==="developer"`, `({role:"admin"})===null`, `({role:"moderator"})===null`, `({})===null`.
  - `ringDash(50, 58).offset` ≈ `circumference/2`; `ringDash(140, 58).offset === 0`; `ringDash(-5, 58).offset === circumference`.
  - `scalePoints([1,1,1], 100, 50, 0)` gives three points with equal y (flat series does not divide by zero); x of first = 0, last = 100.
  - `smoothPath([[0,10],[10,0]])` starts `M0,10` and contains one `C`.
  - `summarise([ok, warning, unknown])` → state `warning`, problems `[warning, unknown]`; all ok → `ok`, `[]`.
  - `goLiveShare([{state:"ok"},{state:"ok"},{state:"warning"},{state:"error"}]) === 50`; `goLiveShare([]) === null`.
  - `uptimeLabel(null, null, now) === "No data yet"`; `uptimeLabel(0.999, sinceLessThan7DaysAgo, now)` contains `"collecting since"`; with since ≥ 7 days ago it reads `"7 days"`.
  - `stageCounts([{},{status:"viewing"},{status:"new"}])` → `{ new: 2, viewing: 1 }`.
  - `avgFirstReplyHours([{createdAt:0,firstRespondedAt:3_600_000},{createdAt:0,firstRespondedAt:null}]) === 1`; none replied → `null`.
  - `needsReply([{status:"new",createdAt:now-25h},{status:"new",createdAt:now-2h},{status:"contacted",createdAt:now-48h}], now) === 1`.
  - `dailyCounts([now, now-1d, now-1d], 3, now)` → `[0, 2, 1]`; an event at 23:00 UTC counts on the next SAST day.
- [ ] **Step 2:** Run `node tests/console-part1.test.mjs` — Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement the four modules (pure, no imports from server code). `smoothPath`: for each pair, control points at the horizontal midpoint (`C mx,y0 mx,y1 x1,y1`).
- [ ] **Step 4:** Run the test — Expected: `console-part1: all checks passed`.
- [ ] **Step 5:** Add the CI step; commit.

### Task 2: Aurora theme and fonts

**Files:**
- Create: `src/app/console/aurora.css`
- Modify: `src/app/console/layout.tsx`, `src/app/console/_components/console-shell.tsx` (root wrapper only)

- [ ] **Step 1:** `aurora.css` defines, under `.console-aurora`: the spec's colour tokens as CSS variables, and re-points the kit's existing variables for console descendants: `--ink:#eef1fb; --ink-muted:#c3c9da; --ink-subtle:#8b93ab; --brand:#8f9bff; --brand-hover:#aab3ff; --brand-quiet:rgba(124,92,255,.16)` (check each ≥ 4.5:1 on `#070a18` and on the panel tint); `--aurora-grad`, `--aurora-stroke`, `--aurora-glow`; classes `.aurora-canvas` (fixed radial glows + drifting glow, transform-only keyframe), `.glass` (spec's glass), `.glass-stroke` (masked 1px gradient border, hover opacity 1 + lift + glow), keyframes `aurora-draw`, `aurora-fadeup`, `aurora-grow`, `aurora-pulse`; a `@media (prefers-reduced-motion: reduce)` block that removes all of them.
- [ ] **Step 2:** `layout.tsx`: load `Sora` (300–600), `Plus_Jakarta_Sans` (400–700), `JetBrains_Mono` (400–500) with `display: "swap"`, `subsets: ["latin"]`, CSS variables `--font-display`, `--font-ui`, `--font-code`; import `./aurora.css`; pass the variable classes to the shell (prop `fontClassName`).
- [ ] **Step 3:** Shell root: add `console-aurora` + `fontClassName` + `font-[family-name:var(--font-ui)]`, background `#070a18`, render `<div className="aurora-canvas" aria-hidden />` behind content.
- [ ] **Step 4:** `npx tsc --noEmit` passes; `npm run dev`, open `/console` signed out: gate renders on the aurora canvas in the new fonts. Commit.

### Task 3: Re-skin the kit

**Files:** Modify `src/app/console/_components/ui.tsx` (same exports and props).

- [ ] **Step 1:** `Panel` → glass + glass-stroke, radius 22px, header title in `--font-display`; `StatTile` → glass metric card (value 34px Sora tabular, optional `footer` for a sparkline), hover glow when `href`; `PageHeader` title in Sora 26px weight 400; `Button` primary = gradient fill white text, secondary = glass outline; `Segmented` active = gradient; `StateBadge`/`Pill`/`Delta` use the spec's status colours with icon or word; `Skeleton` shimmer on glass; `Empty` dashed glass; `ErrorNotice` "not connected" text says App Hosting uses the backend's own account and local dev uses `FIREBASE_SERVICE_ACCOUNT` in `.env.local`.
- [ ] **Step 2:** `npx tsc --noEmit` and `npx eslint src/app/console` pass. Commit.

### Task 4: Aurora chart components

**Files:** Create `src/app/console/_components/aurora-charts.tsx`
**Interfaces (consumes Task 1):** `Gauge({ value: number | null; label: string; caption?: string; tone?: "aurora" | "rose" })` (null → dashed track + "—"), `AreaChart({ current: number[]; previous?: number[]; labels: string[]; valueLabel: (n:number)=>string; height?: number })` (gradient stroke + glow + fill, previous dashed, hover crosshair + tooltip showing that day), `Sparkline({ values: number[] })`, `BarChart({ values: number[]; labels: string[] })`, `HealthStrip({ items: HealthItem[] })` (green "All systems normal" or each problem as a linked chip with icon + word).

- [ ] **Step 1:** Implement with SVG and the Task 1 maths; unique gradient ids via `useId()`; draw/grow animations via the aurora keyframes; every chart has an accessible text summary (`<title>`/`aria-label` with min/max/latest).
- [ ] **Step 2:** tsc + eslint pass. Commit.

### Task 5: Shell redesign and developers-only access

**Files:**
- Modify: `src/app/console/_components/console-shell.tsx`, `src/app/console/_lib/console-client.tsx` (`role: "developer"`), `src/lib/server/console-auth.ts` (use `consoleRoleFor`; `CONSOLE_ROLES = ["developer"]`), `src/app/api/console/me/route.ts` if it narrows roles.

- [ ] **Step 1:** Server: `consoleRoute` refuses any caller where `consoleRoleFor(decoded) === null` with 403 "The developer console is for developer accounts. Admins and moderators use /admin."
- [ ] **Step 2:** Shell layout per spec: sidebar 236px glass with groups — Overview (Dashboard, Go-live), People (Users & roles), Health (Speed = `/console/performance`, Errors, Event log), Operations (Site switches, Tools, E-mail), Platform (Deploys, Firebase, Data integrity); active item gradient marker; "Use the site as" block kept; account card (initial, e-mail, role, two-step status from `user.multiFactor.enrolledFactors.length`); top bar: greeting by SAST hour ("Good morning/afternoon/evening"), SAST date + time, `Live · App Hosting · <sha>` pill from `build`, bell with the health-strip problem count (Task 6 endpoint; hidden when 0). Phone: top bar + drawer as today. Gate screens restyled on glass; denied text mentions developer accounts only.
- [ ] **Step 3:** tsc + eslint; dev server: signed-in developer sees the new shell on every route; a non-developer sees the gate. Commit.

### Task 6: Server data — health summary and dashboard

**Files:**
- Create: `src/lib/server/console-health.ts`, `src/lib/server/console-dashboard.ts`, `src/app/api/console/health-summary/route.ts`, `src/app/api/console/dashboard/route.ts`
- Modify: `src/app/console/_lib/types.ts` (export `HealthSummary`, `Dashboard`)

**Interfaces (produced):**
- `getHealthSummary(): Promise<{ items: HealthItem[]; uptime: { ratio: number | null; since: string | null; lastCheckOk: boolean | null; error?: string }; rollouts: Array<{ id: string; sha: string; state: string; createdAt: string }>; backups: { pitr: boolean | null; lastBackupAt: string | null; error?: string }; firestore: { readsToday: number | null; writesToday: number | null; error?: string }; goLive: number | null }>` — items: `site` (uptime last check), `rollout` (latest rollout state), `nightly` (`platform_config/nightly` ok/age ≤ 26h), `rules` (`getFirebaseStatus()` rules match), `backups` (PITR on and a backup within 26h; "unknown" before the first).
- `getDashboard(): Promise<{ people: { total; newDaily: number[]; confirmedPct: number | null; byRole: Record<string, number>; agentsWaiting: number }; forms: { thisWeek: number; lastWeek: number; stages: Record<string, number>; avgFirstReplyHours: number | null; needsReply: number }; listings: { live: number; examples: number; viewsDaily: number[]; viewsPrevDaily: number[]; enquiriesDaily: number[] } }>` — enquiries + applications counted together in `forms`; views from `listing_stats` (sum per SAST day); no contact fields read into the response.
- Both routes: `consoleRoute`, `Cache-Control: no-store`. Google calls via `googleApi()`: Monitoring `projects/dynasty-estates/timeSeries` (uptime `check_passed` 7 days; Firestore `document/read_count`, `document/write_count` today), App Hosting `.../backends/dynasty-estates/rollouts` (last 5), Firestore Admin `.../databases/(default)` (PITR) and `.../backupSchedules` + `.../locations/nam5/backups` (latest `snapshotTime`). Each call's failure fills that block's `error` and its item `unknown`.

- [ ] **Step 1:** Implement using Task 1 helpers; read `listing_stats`, `inquiries`, `applications`, `practitioners` (status `pending`), Auth users (`listUsers`), `properties` (`status` in public statuses, `example`).
- [ ] **Step 2:** With the dev server and a developer token, `GET /api/console/health-summary` and `/api/console/dashboard` return 200; every number checked against a direct Admin SDK count (record in the PR). Commit.

### Task 7: Deploys on App Hosting

**Files:** Modify `src/lib/server/platform-checks.ts` (`getDeploys`: replace `vercelDeployments()` with `appHostingRollouts()` returning `{ connected; rollouts: Array<{ id; sha; state; createdAt; buildId }>; error? }`), `src/app/console/deploys/page.tsx` (replace the Vercel panel with an "App Hosting rollouts" `DataTable`-style list: SHA (mono), state badge, created, link to the Firebase console rollouts page); remove `VERCEL_*` reads.

- [ ] **Step 1:** Implement; tsc + eslint.
- [ ] **Step 2:** Dev server: Deploys lists the real rollouts (≥ 5 exist on 4 Dec). Commit.

### Task 8: The dashboard

**Files:** Modify `src/app/console/page.tsx` (rewrite)

- [ ] **Step 1:** Layout per spec "Dashboard, top to bottom": `HealthStrip`; health row (Gauge uptime with `uptimeLabel`; Gauge go-live share linking to `/console/go-live`; errors panel from `/api/console/overview` errors; speed panel p75 LCP from overview vitals; deploys panel last 3 rollouts; Firebase panel rules/backups/Firestore today); People & Enquiries row (StatTiles accounts with new-signups Sparkline, confirmed %, by role, agents waiting; forms this week vs last with `Delta`, stage chips, avg first reply, needs-reply count in red with icon + words); Listings row (live real vs example, AreaChart views 30 days vs previous, BarChart enquiries 14 days). Every block handles loading (Skeleton), error (ErrorNotice) and not-connected states.
- [ ] **Step 2:** tsc + eslint; dev server as a developer: every figure matches Task 6's checked values; reduced motion emulated shows final states without animation. Commit.

### Task 9: Restyle sweep, docs

**Files:** Modify any `src/app/console/**/page.tsx` with hard-coded old colours (`bg-[#0a1517]`, `bg-[#071113]`, `text-emerald-*` for brand); `docs/console/PLAN.md` (part 1 status, developers-only, App Hosting); `docs/DEPLOYMENT.md` § 0 (uptime check, alert, IAM roles).

- [ ] **Step 1:** `grep -rn "#0a1517\|#071113\|#060d0e" src/app/console` → replace with kit/glass classes; open all 11 pages at 1280px and 375px, signed in as a developer, console log clean.
- [ ] **Step 2:** Full checks: `npx tsc --noEmit`, `npx eslint src`, every CI unit suite, `npm run build`. Commit, push, PR, screenshots in the PR.
