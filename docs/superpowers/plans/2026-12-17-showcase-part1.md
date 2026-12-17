# Showcase Mode, part 1: deployment and lock — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The same code can run as a private, closed **showcase** deployment on its own Firebase project, with a Showcase Mode switch in its Developer Console. Live behaves exactly as before.

**Architecture:**
- One build-time setting, `NEXT_PUBLIC_SITE_MODE=showcase`, turns on showcase behaviour. It is unset on live. A guard refuses to build or start if the setting and the Firebase project disagree.
- In showcase mode, `src/proxy.ts` closes every page behind a signed cookie. The cookie is issued by `/api/showcase/gate` to developer accounts, and to `showcase` accounts while the switch is on.
- Robots, sitemap, headers and mail are switched off for search engines and sending.
- `/console/showcase` holds the switch, stored in `platform_config/showcase`.

**Tech Stack:** Next.js 16 (App Router, `proxy.ts`), Firebase Admin SDK, Firebase App Hosting, Node unit tests (`tests/*.test.mjs`, plain `node`), emulator end-to-end tests (`tests/e2e/`).

**Spec:** `docs/superpowers/specs/2026-12-17-showcase-design.md` (sections 7.1–7.3, 7.9, 8, 9 step 1).

**Parts 2–4** each get their own plan once this part is merged and the `dynasty-showcase` project exists:
- part 2: cast and listings;
- part 3: activity generator;
- part 4: persona bar and phone pass.

Parts 2 and 3 read the listing, stats and enquiry shapes, which project A (DESKTOP-1794DH9) is still changing, so they are planned against the code as it is then.

## Global Constraints

- `NEXT_PUBLIC_SITE_MODE`: the only showcase value is `"showcase"`. Unset or anything else means live.
- Live Firebase project ID: `dynasty-estates`. Showcase project ID: `dynasty-showcase`. Showcase origin: `https://showcase.dynastyestates.co.za`.
- **The guard:**
  - showcase mode with project `dynasty-estates` fails the build and the server start;
  - live mode with project `dynasty-showcase` fails the same way.
  - Emulator projects (`demo-*`) are allowed in either mode.
- **Gate cookie:**
  - name `dyn_showcase`;
  - `HttpOnly`, `Secure` (except on `http://` local), `SameSite=Lax`, `Path=/`;
  - lifetime **8 hours**;
  - signed with HMAC-SHA256 using `SHOWCASE_GATE_SECRET` (at least 32 characters).
  - A missing or short secret means **closed** (it fails closed).
- **Persona claim:** custom claim `showcase: true`. Developer accounts (`developer: true` or `role: "developer"`) may always enter.
- **Switch document:** `platform_config/showcase` = `{ on: boolean, updatedAt: string, updatedBy: string }`. It is server-only: `platform_config` already denies all browser access in `firestore.rules`, so the rules don't change.
- **Live must not change behaviour:** robots, sitemap, headers, mail and every page stay the same when `NEXT_PUBLIC_SITE_MODE` is unset. The only visible change on live is an "Open showcase" link in the console sidebar.
- `COLLABORATION.md`:
  - claim in `WORKING_ON.md` and push the claim first;
  - branch `LEADEPC346/showcase-part1`;
  - don't touch `/agent/*`, `/seller/*`, `/agency`, `dashboard-ui.tsx` (claimed by DESKTOP-1794DH9).
- Copy: sentence case, plain words. The console's wording test (`tests/console-wording.test.mjs`) must stay green.
- Every new `tests/*.test.mjs` also gets its own step in `.github/workflows/ci.yml` (`run-unit.mjs` finds it locally, CI lists steps explicitly).
- Read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md` before writing `src/proxy.ts`. `middleware.ts` is deprecated in Next 16.

## Review Focus

1. **A tampered, expired, or wrongly signed cookie** (or no `SHOWCASE_GATE_SECRET` at all) must show the closed page, never a 500 or an open site. Task 2 tests this.
2. **What the closed page itself needs must still load through the wall:** `/_next/*` assets, files in `public/` (fonts, logo, hero images), `/auth/*` sign-in and `/favicon.ico`. Otherwise you can't sign in to a closed showcase. Task 2 tests this.
3. **The nightly job must still reach the showcase:** Cloud Scheduler calls `/api/cron/nightly` with no cookie (it has its own `CRON_SECRET`), and parts 2–3 depend on it. Task 2 tests this.
4. **A persona while the switch is off** gets no new cookie (403), while a developer still does. Task 4 tests this. An already-issued persona cookie lives out its 8 hours. Accepted and documented in task 6, because the proxy does not read Firestore per request.
5. **Live is untouched with the setting unset:**
   - the proxy passes everything;
   - `/showcase/closed`, `/api/showcase/gate` and `/api/console/showcase` return 404;
   - robots and the sitemap are unchanged, and there is no `X-Robots-Tag`.

   Tasks 1, 2, 4 and 5 test this.

---

### Task 1: Site mode, the project guard, and closed-to-search-engines settings

**Files:**
- Create: `src/lib/site-mode.ts` (pure, no imports, so plain `node` can test it)
- Modify: `next.config.ts` (call the guard; pass `showcase` to `securityHeaders`)
- Modify: `src/lib/security-headers.ts` (`HeaderEnv.showcase`, `X-Robots-Tag`)
- Modify: `src/app/robots.ts`, `src/app/sitemap.ts`
- Modify: `src/lib/server/mail.ts` (skip in showcase)
- Test: `tests/site-mode.test.mjs` (new), `tests/security-headers.test.mjs` (extend)
- Modify: `.github/workflows/ci.yml` (step for `site-mode.test.mjs`)

**Interfaces:**
- Produces, all in `src/lib/site-mode.ts`:
  - `type SiteMode = "live" | "showcase"`
  - `siteModeOf(env: Record<string, string | undefined>): SiteMode`
  - `isShowcase(): boolean` (reads `process.env.NEXT_PUBLIC_SITE_MODE`, inlined at build)
  - `siteModeProblem(env): string | null` (the guard's message, or null)
  - `assertSiteMode(env): void` (throws `Error(siteModeProblem)`)
  - `SHOWCASE_ORIGIN = "https://showcase.dynastyestates.co.za"`
  - `showcaseMailSkipReason(mode: SiteMode): string | null`
- `securityHeaders(env: HeaderEnv)`: `HeaderEnv` gains `showcase: boolean`.

- [ ] **Step 1: Claim and branch.** Add a `WORKING_ON.md` line (LEADEPC346, `LEADEPC346/showcase-part1`, "Showcase part 1: `site-mode.ts`, `proxy.ts`, `/api/showcase/*`, `/console/showcase`, robots/sitemap/headers/mail showcase switches, `apphosting.showcase.yaml`"), commit, push to `main`, then `git switch -c LEADEPC346/showcase-part1`. Merge the design branch `LEADEPC346/showcase-design` into it first so the spec travels with the code.

- [ ] **Step 2: Write the failing test `tests/site-mode.test.mjs`**

```js
import assert from "node:assert/strict";
import { siteModeOf, siteModeProblem, assertSiteMode, showcaseMailSkipReason } from "../src/lib/site-mode.ts";

const live = { NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-estates" };
const show = { NEXT_PUBLIC_SITE_MODE: "showcase", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-showcase" };

assert.equal(siteModeOf(live), "live");
assert.equal(siteModeOf({ NEXT_PUBLIC_SITE_MODE: " showcase " }), "showcase", "trimmed");
assert.equal(siteModeOf({ NEXT_PUBLIC_SITE_MODE: "Showcase" }), "live", "exact value only");
assert.equal(siteModeOf({ NEXT_PUBLIC_SITE_MODE: "" }), "live");

assert.equal(siteModeProblem(live), null);
assert.equal(siteModeProblem(show), null);
assert.match(siteModeProblem({ ...show, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-estates" }), /showcase.*dynasty-estates/i);
assert.match(siteModeProblem({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-showcase" }), /dynasty-showcase/);
assert.equal(siteModeProblem({ ...show, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-dynasty-dev" }), null, "emulators either way");
assert.throws(() => assertSiteMode({ ...show, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-estates" }));

assert.equal(showcaseMailSkipReason("live"), null);
assert.equal(showcaseMailSkipReason("showcase"), "Showcase: e-mail is never sent.");
```

- [ ] **Step 3: Run it and check it fails.** Run `node tests/site-mode.test.mjs`. Expected: it fails because `site-mode.ts` doesn't exist.

- [ ] **Step 4: Implement `src/lib/site-mode.ts`** with the interfaces above. In `next.config.ts`, call `assertSiteMode(process.env)` at the top level, so both `next build` and `next start` stop.

- [ ] **Step 5: Extend `tests/security-headers.test.mjs`.**
  - Add `showcase: false` to the existing `live` and `local` objects.
  - Assert `header(live, "X-Robots-Tag") === undefined`.
  - Assert that `header({ ...live, showcase: true }, "X-Robots-Tag") === "noindex, nofollow"`.

  Then add the header in `securityHeaders` and pass `showcase: siteModeOf(process.env) === "showcase"` from `next.config.ts`.

- [ ] **Step 6: Robots, sitemap and mail.** All three are small branches; live keeps today's code path.
  - In `robots.ts`, when `isShowcase()`, return `{ rules: [{ userAgent: "*", disallow: "/" }] }` with no `sitemap`.
  - In `sitemap.ts`, when `isShowcase()`, return `[]` before any data read.
  - In `mail.ts` `sendMail`, add `else if (showcaseMailSkipReason(siteModeOf(process.env)))` right after the emulator branch, recording that reason as `skipped`.

- [ ] **Step 7: Run the tests.**
  - `node tests/site-mode.test.mjs && node tests/security-headers.test.mjs && npm test`: all pass.
  - `npx tsc --noEmit`: no errors.

- [ ] **Step 8: Add the CI step** `run: node tests/site-mode.test.mjs` next to the security-headers step in `ci.yml`, then commit: `Showcase part 1: site mode, project guard, robots/sitemap/headers/mail closed in showcase`.

---

### Task 2: The gate (signed cookie and which paths are open)

**Files:**
- Create: `src/lib/showcase-gate.ts` (pure apart from `node:crypto`)
- Test: `tests/showcase-gate.test.mjs` (new), plus its CI step

**Interfaces:**
- Produces:
  - `GATE_COOKIE = "dyn_showcase"`, `GATE_TTL_MS = 8 * 60 * 60 * 1000`
  - `type GateKind = "developer" | "persona"`
  - `signGate(p: { uid: string; kind: GateKind; expiresAt: number }, secret: string): string`. The value is `${uid}.${kind}.${expiresAt}.${base64url(hmac)}`.
  - `verifyGate(value: string | undefined, now: number, secret: string): { uid: string; kind: GateKind } | null`. Returns null for a short secret (< 32 chars), bad shape, bad signature (compare with `timingSafeEqual`), or `expiresAt <= now`.
  - `gatePathIsOpen(pathname: string): boolean`
  - `gateDecision(input: { mode: SiteMode; pathname: string; cookie?: string; now: number; secret: string }): "pass" | "closed"`
- Open paths (exact list):
  - `/showcase/closed`
  - `/auth` and `/auth/*`
  - `/api/showcase/gate`
  - `/api/platform/build`
  - `/api/cron/*`
  - `/api/telemetry/*`
  - `/_next/*`
  - `/favicon.ico`, `/icon.png`, `/robots.txt`
  - any path whose last segment has a file extension (files in `public/`). The `sitemap.xml` route is the exception: it stays behind the wall.

- [ ] **Step 1: Write the failing test `tests/showcase-gate.test.mjs`**

```js
import assert from "node:assert/strict";
import { signGate, verifyGate, gateDecision, GATE_TTL_MS } from "../src/lib/showcase-gate.ts";

const secret = "s".repeat(40);
const now = Date.UTC(2027, 0, 10, 9);
const good = signGate({ uid: "u1", kind: "persona", expiresAt: now + GATE_TTL_MS }, secret);

assert.deepEqual(verifyGate(good, now, secret), { uid: "u1", kind: "persona" });
assert.equal(verifyGate(good, now + GATE_TTL_MS, secret), null, "expired");
assert.equal(verifyGate(good, now, "t".repeat(40)), null, "other secret");
assert.equal(verifyGate(good.replace("persona", "developer"), now, secret), null, "tampered kind");
assert.equal(verifyGate("garbage", now, secret), null);
assert.equal(verifyGate(undefined, now, secret), null);
assert.equal(verifyGate(good, now, "short"), null, "short secret fails closed");

const at = (pathname, cookie, mode = "showcase", s = secret) => gateDecision({ mode, pathname, cookie, now, secret: s });
assert.equal(at("/", undefined), "closed");
assert.equal(at("/", good), "pass");
assert.equal(at("/", good, "showcase", ""), "closed", "no secret configured");
assert.equal(at("/property/x", undefined, "live"), "pass", "live is never gated");
for (const p of ["/showcase/closed", "/auth/login", "/api/showcase/gate", "/api/platform/build", "/api/cron/nightly",
                 "/_next/static/chunks/a.js", "/favicon.ico", "/hero/one.webp", "/robots.txt"]) {
  assert.equal(at(p, undefined), "pass", p);
}
for (const p of ["/sitemap.xml", "/api/listings/abc/status", "/console", "/agency", "/search"]) {
  assert.equal(at(p, undefined), "closed", p);
}
```

- [ ] **Step 2: Run it and check it fails.** Run `node tests/showcase-gate.test.mjs`. Expected: it fails because the module doesn't exist.

- [ ] **Step 3: Implement `src/lib/showcase-gate.ts`** with the interfaces above. Use `createHmac("sha256", secret)` over `${uid}.${kind}.${expiresAt}`. A uid may not contain `.` (Firebase uids don't), so `verifyGate` splits on `.` into exactly four parts.

- [ ] **Step 4: Run the tests.** Run `node tests/showcase-gate.test.mjs && npm test`. Expected: all pass.

- [ ] **Step 5: Add the CI step and commit:** `Showcase part 1: gate cookie and open paths (pure, tested)`.

---

### Task 3: The wall (`src/proxy.ts`) and the closed page

**Files:**
- Create: `src/proxy.ts`
- Create: `src/app/showcase/closed/page.tsx`

**Interfaces:**
- Consumes: `gateDecision`, `GATE_COOKIE` (task 2) and `siteModeOf` (task 1).
- Produces: nothing new for other tasks. On a `"closed"` decision, the request is **rewritten** (not redirected) to `/showcase/closed?next=<original path>` with `X-Robots-Tag: noindex, nofollow`.

- [ ] **Step 1: Implement `export function proxy(request: NextRequest)`.**
  - In live mode, return `NextResponse.next()` straight away. Live pays only this check.
  - Otherwise call `gateDecision` with `request.cookies.get(GATE_COOKIE)?.value`, `Date.now()` and `process.env.SHOWCASE_GATE_SECRET ?? ""`.
  - For `/api/*` paths that are closed, return a `401` JSON `{ error: "Showcase is private." }` instead of the page.
  - No `config.matcher`: `gatePathIsOpen` already lets assets through, and a matcher can't depend on the mode.

- [ ] **Step 2: Implement the closed page.**
  - If `!isShowcase()`, call `notFound()`, so live 404s.
  - Otherwise show a plain centred card:
    - heading "Dynasty Showcase";
    - line "This is a private preview of Dynasty Estates.";
    - a button "Sign in" linking to `/auth/login?next=<next>`.
  - `metadata.robots = { index: false, follow: false }`. No listings, names or figures appear on this page.

- [ ] **Step 3: Check it locally on the emulators in showcase mode.**
  - Start the site: `NEXT_PUBLIC_SITE_MODE=showcase SHOWCASE_GATE_SECRET=<40 random chars> npm run dev:emulators`. The emulator project is `demo-*`, so the guard allows it.
  - Open `/`, `/search` and `/console`. Expected: the closed card each time, with page styles and fonts loaded.
  - Open `/auth/login`. Expected: the normal sign-in page.
  - `curl -i localhost:3200/api/listings/x/status`. Expected: `401` with the JSON body.
  - `curl -i localhost:3200/api/cron/nightly`. Expected: the nightly route's own answer (401 for the missing `CRON_SECRET`), not the wall's.

- [ ] **Step 4: Check live mode.** Restart with `npm run dev:emulators` and no showcase variables. Expected: `/` renders as before, and `/showcase/closed` returns 404.

- [ ] **Step 5: Commit:** `Showcase part 1: proxy wall and closed page`.

---

### Task 4: Getting through the gate (`/api/showcase/gate` and the browser side)

**Files:**
- Create: `src/lib/server/showcase.ts`
- Create: `src/app/api/showcase/gate/route.ts`
- Create: `src/components/showcase-gate-sync.tsx`
- Modify: `src/app/layout.tsx` (mount `<ShowcaseGateSync />` inside `<AuthProvider>`, only when `isShowcase()`)
- Test: `tests/e2e/showcase-gate.e2e.mjs` (follow the existing `tests/e2e/` pattern and register it in `tests/e2e/run.mjs`)

**Interfaces:**
- Consumes: `signGate`, `GATE_COOKIE`, `GATE_TTL_MS` (task 2) and `isShowcase` (task 1).
- Produces, in `src/lib/server/showcase.ts`:
  - `SHOWCASE_DOC = "platform_config/showcase"`
  - `readShowcaseSwitch(): Promise<{ on: boolean; updatedAt: string | null; updatedBy: string | null }>`. A missing document means `on: false`.
  - `writeShowcaseSwitch(on: boolean, by: string): Promise<void>`
  - `gateFor(decoded: { uid: string; developer?: unknown; role?: unknown; showcase?: unknown }, switchOn: boolean): GateKind | null`. Developer → `"developer"`; `showcase === true` and the switch on → `"persona"`; otherwise null.
- Route behaviour:
  - `POST /api/showcase/gate` takes `Authorization: Bearer <ID token>`. It verifies with `checkRevoked`. When `gateFor(...)` gives a kind, it sets the cookie and answers `{ ok: true, kind }`. Otherwise it answers `403 { error }`.
  - `DELETE` clears the cookie.
  - Both answer `404` when `!isShowcase()`.

- [ ] **Step 1: Write the failing e2e test `tests/e2e/showcase-gate.e2e.mjs`** against `gateFor`, `readShowcaseSwitch` and `writeShowcaseSwitch` on the emulators:
  - with no document, `readShowcaseSwitch()` gives `{ on: false, ... }`;
  - `gateFor({ uid: "d", developer: true }, false) === "developer"`;
  - `gateFor({ uid: "p", showcase: true }, false) === null`;
  - after `writeShowcaseSwitch(true, "dev@dynasty.test")`, `readShowcaseSwitch()` is on, with `updatedBy` set;
  - `gateFor({ uid: "p", showcase: true }, true) === "persona"`;
  - `gateFor({ uid: "b", role: "buyer" }, true) === null`.

- [ ] **Step 2: Run it and check it fails.** Run `npm run test:e2e`. Expected: the new file fails because the module doesn't exist.

- [ ] **Step 3: Implement `src/lib/server/showcase.ts` and the route.** The cookie is `Secure` unless the request URL is `http:`.

- [ ] **Step 4: Implement `ShowcaseGateSync` (a client component that renders nothing).**
  - When `useAuth()` has a `user` and isn't loading, it POSTs once per uid with `await user.getIdToken()`.
  - On `ok` while the path is `/showcase/closed`, it calls `router.replace(next ?? "/")` and then `router.refresh()`.
  - On `403`, it does nothing (the closed page stays).
  - When `user` becomes null after loading, it sends `DELETE`.

- [ ] **Step 5: Run the tests.** Run `npm run test:e2e && npm test`. Expected: all pass.

- [ ] **Step 6: Check by hand on the emulators in showcase mode** (as in task 3, step 3).
  - Sign in as `dev@dynasty.test`. Expected: you land back on `/` with the site open.
  - Sign out. Expected: the closed card returns.
  - Sign in as `buyer@dynasty.test`. Expected: it stays closed.

- [ ] **Step 7: Commit:** `Showcase part 1: gate route, browser sync, switch storage`.

---

### Task 5: The Showcase switch in the Developer Console

**Files:**
- Create: `src/app/api/console/showcase/route.ts`
- Create: `src/app/console/showcase/page.tsx`
- Modify: `src/app/console/_components/console-shell.tsx` (nav item)
- Test: `tests/console-part1.test.mjs` or a new `tests/showcase-console.test.mjs`, whichever matches how the nav is tested today. Check `console-part1.test.mjs` first.

**Interfaces:**
- Consumes: `consoleRoute`, `recordConsoleEvent` (`src/lib/server/console-auth.ts`), `readShowcaseSwitch`, `writeShowcaseSwitch` (task 4), `isShowcase`, `SHOWCASE_ORIGIN` (task 1).
- Produces:
  - `GET /api/console/showcase` → `{ on, updatedAt, updatedBy, build: { here: string | null, live: string | null } }`;
  - `PUT` with `{ on: boolean }` → the same shape, and records console event `showcase.switch` with the text "Showcase Mode on" or "Showcase Mode off".
  - Both answer `404` when `!isShowcase()`.
  - `build.live` comes from fetching `https://dynastyestates.co.za/api/platform/build` with a 3-second timeout; it is null on failure.

- [ ] **Step 1: Write the failing test for the nav rule.**
  - Export `consoleNav(mode: SiteMode)` from `console-shell.tsx`, or move the list to a pure `src/app/console/_lib/nav.ts` if the shell imports client-only code that plain node can't load.
  - Assert: in `"showcase"` the System group contains `{ href: "/console/showcase", label: "Showcase" }`.
  - Assert: in `"live"` it contains `{ href: SHOWCASE_ORIGIN + "/console/showcase", label: "Open showcase" }` and no `/console/showcase`.

- [ ] **Step 2: Run it and check it fails.** Run `node tests/<file>`. Expected: it fails.

- [ ] **Step 3: Implement the nav, the route and the page.**
  - The page uses the console kit (`_components/ui.tsx`).
  - **A "Showcase Mode" panel** with an on/off switch and the line: "On: the showcase cast can sign in. Off: only developer accounts can enter." Under it, a note: "Turning it off stops new sign-ins at once. Anyone already inside keeps access for up to 8 hours."
  - **A "Build" panel** showing "This showcase: `<sha7>`" and "Live: `<sha7>`", with a warning pill "Behind live" when they differ.
  - The page calls `notFound()` outside showcase mode.
  - The external "Open showcase" link opens in a new tab (`target="_blank" rel="noopener"`).

- [ ] **Step 4: Run the tests.** Run the new test plus `node tests/console-wording.test.mjs && npm test && npx tsc --noEmit`. Expected: all pass.

- [ ] **Step 5: Check by hand on the emulators in showcase mode.**
  - Toggle the switch. Expected: the value survives a reload, and `/console/events` shows `showcase.switch`.
  - Sign in as an account given `showcase: true`: with the switch on you get in; with it off you see the closed card.
  - To give the account the claim, set it with a one-off Admin SDK call on the emulator. Don't add a script for it; part 2 creates the cast.

- [ ] **Step 6: Commit:** `Showcase part 1: Showcase switch in the developer console`.

---

### Task 6: Deployment configuration and the owner's runbook

**Files:**
- Create: `apphosting.showcase.yaml`
- Modify: `scripts/firebase-deploy.mjs` (`--project showcase`)
- Modify: `DEPLOYMENT.md` (new section "The showcase")
- Modify: `WORKING_ON.md` (standing note from spec 7.9)

**Interfaces:** none in code.

- [ ] **Step 1: Write `apphosting.showcase.yaml`.**
  - Check the current Firebase App Hosting documentation for environment-specific files (`apphosting.<environment>.yaml`, chosen by the backend's environment name) and confirm that a variable here overrides one of the same name in `apphosting.yaml`.
  - Set:
    - `runConfig.minInstances: 1`;
    - the six `NEXT_PUBLIC_FIREBASE_*` values for `dynasty-showcase`. They are filled in from `firebase apps:sdkconfig` once the owner creates the project; until then, placeholders with a `TODO(owner step 1)` comment, each `BUILD`+`RUNTIME`;
    - `NEXT_PUBLIC_SITE_URL: https://showcase.dynastyestates.co.za`;
    - `NEXT_PUBLIC_SITE_MODE: showcase`;
    - `SHOWCASE_GATE_SECRET` as a secret;
    - `BREVO_API_KEY` overridden to an empty value, if the docs confirm an override can clear a secret. If not, the showcase's own `BREVO_API_KEY` secret holds the single character `-`, and the code guard (task 1) still blocks all mail.
  - Say in a comment which secrets the showcase project must hold for `apphosting.yaml`'s names to resolve: `CRON_SECRET`, `MAIL_LINK_SECRET`, `MAIL_FROM_EMAIL`, `MAIL_ALERTS_TO`, `SHOWCASE_GATE_SECRET`.

- [ ] **Step 2: `scripts/firebase-deploy.mjs`.**
  - Accept `--project showcase` (maps to `dynasty-showcase`); the default stays `dynasty-estates`.
  - Print the target project in the confirmation line.
  - Check `node scripts/firebase-deploy.mjs rules --project showcase -- --dry-run`. Expected: it names `dynasty-showcase` and fails only for lack of access until the project exists.

- [ ] **Step 3: `DEPLOYMENT.md` section "The showcase".**
  - Spec section 8's owner steps, in order, with the exact commands:
    - create the project on Blaze;
    - enable Auth (e-mail/password), Firestore (nam5), Storage;
    - create the App Hosting backend from this repository on `main`, environment name `showcase`;
    - create the secrets;
    - the GoDaddy record App Hosting asks for;
    - the Maps key referrer.
  - "Deploy rules to both projects together."
  - The 8-hour cookie note from task 5.

- [ ] **Step 4: Add the `WORKING_ON.md` standing note** under "Recently merged" when merging: "If you change what a console reads, check the showcase generator (part 3)." Commit: `Showcase part 1: App Hosting showcase environment, deploy script target, runbook`.

- [ ] **Step 5: Full check before the PR.**
  - `npm test && npm run test:e2e && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
  - `NEXT_PUBLIC_SITE_MODE=showcase NEXT_PUBLIC_FIREBASE_PROJECT_ID=dynasty-estates npm run build`. Expected: it **fails** with the guard's message.
  - Open the PR to `main` with a test plan.

- [ ] **Step 6: After the owner merges.**
  - Live `/api/platform/build` shows the merge sha.
  - On live:
    - `/showcase/closed`, `/api/showcase/gate` (POST) and `/api/console/showcase` (signed in as a developer) all return 404;
    - `/robots.txt` is unchanged, and there is no `X-Robots-Tag` on `/`;
    - the sidebar shows "Open showcase".
  - The showcase deployment itself is checked once the owner's steps 1–4 are done. Then remove the claim line.
