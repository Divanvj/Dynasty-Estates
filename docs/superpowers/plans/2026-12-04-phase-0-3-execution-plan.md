# Dynasty Estates — Phase 0–3 Execution Plan (go-live on Firebase App Hosting)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take Dynasty Estates from its state on 4 Dec 2026 to running on Firebase App Hosting at `https://dynastyestates.co.za`, with the tracker's Phase 1 exposures closed, then carry on with the remaining launch-blocker build items.

**Architecture:** The Next.js 16 server-rendered app moves from Vercel to a Firebase App Hosting backend `dynasty-estates` in `us-central1`, next to the Firestore database (`nam5`). App Hosting builds from GitHub `main`. Secrets live in Cloud Secret Manager. The nightly job is called by Cloud Scheduler instead of Vercel Cron. DNS stays at GoDaddy; only the website records change, and the GoDaddy mail records stay.

**Tech Stack:** Next.js 16.4.6, React 19, Firebase (Auth, Firestore, Storage, App Hosting), firebase-tools ≥ 15.37, gcloud (Cloud Scheduler, Firestore backups), GoDaddy DNS, Brevo.

**Spec:** the Go-Live Tracker (https://claude.ai/artifact/94B8e5KTcx8CYX5R36ooGg), `docs/TO-DO.md`, `docs/HANDOVER.md`, and the owner's decision of 4 Dec 2026 to host on Firebase App Hosting instead of Vercel. The decision replaces tracker decision 7's "Vercel Pro" and changes item 2.17.

## State on 4 Dec 2026 (the starting point)

- PRs #1–#10 and #12–#22 merged on 29 Nov with CI green. Live (Vercel) runs `main` @ `7002018`. **#11 is still open** and waits for `MAIL_LINK_SECRET`.
- It is not yet known whether the Firestore and Storage rules from #2, #7, #8 and #9 were deployed. Task 0.3 finds out.
- Firebase: Blaze plan, Firestore `(default)` in `nam5`, Hosting site `dynasty-estates.web.app` empty, **no App Hosting backend**. `apphosting.yaml` and the `apphosting` block in `firebase.json` exist but have never been used.
- Domain: GoDaddy DNS (`ns29/ns30.domaincontrol.com`). Apex `A 15.197.148.33, 3.33.130.190` (GoDaddy parking), `www` CNAME → apex. **MX `smtp.secureserver.net` / `mailstore1.secureserver.net` and TXT `v=spf1 include:secureserver.net -all` carry the `info@` mailbox and must stay.**
- Code coupled to Vercel: `src/lib/server/firebase-admin.ts` (key from env only), `next.config.ts` (`VERCEL_GIT_COMMIT_SHA`, `VERCEL_ENV`), `src/lib/site-url.ts` (fallback origin), `src/lib/server/platform-checks.ts` and `src/app/console/deploys/page.tsx` (Vercel API panel, Vercel wording in fixes), `vercel.json` (cron), and the docs `DEPLOYMENT.md`, `docs/DEPLOYMENT.md`, `COLLABORATION.md`, `README.md`, `docs/ARCHITECTURE.md`, `.env.example`.

## Progress (updated 4 Dec 2026, end of day, LEADEPC346)

| Task | State |
|---|---|
| 0.1 MCP tools | Firebase npx cache repaired; both tools connect after the owner sets `MCP_TIMEOUT` and restarts the app |
| 0.2 Workspace | `npm ci` done. **Waiting on the owner:** `.env.local` and `TEST_ACCOUNTS.md` |
| 0.3 Live rules | ✅ Firestore and Storage rules live = `main` (deployed 29 Nov 20:06/20:07 UTC); dry runs of rules, storage and indexes pass |
| 0.4 Plan PR / tracker | ✅ This PR (#23); Go-Live Tracker updated (items, decision 7, updates u022–u024, next steps 16–20) |
| 1.1 Rules deploy | ✅ **Done** already (see 0.3) |
| 1.2–1.5 | Owner / Divan: `MAIL_LINK_SECRET` then #11; Firebase console security; branch protection (none on `main`); `ownerEmail` clean-up |
| 2.1 Host-neutral code | ✅ **PR #24 merged** 4 Dec 15:12 UTC, live on Vercel (93105b9) |
| 2.2–2.8 | Owner / Divan steps, in order: secrets → backend → smoke test → Scheduler → DNS → e-mail → Search Console |
| 3.3 Tracker 2.14 | ✅ (2.14 part) **PR #25**, CI green (rules 251/251). Tracker 2.7 not started: it changes the listing wizard and needs a signed-in check |
| 3.5 Tracker 2.8 | ✅ **PR #26**, CI green (rules 193/193) |
| Trial merge | ✅ #23 + #24 + #25 + #26 on `main`: only conflict a one-line CI step (keep both); tsc, lint, all unit suites, 258 Firestore + 28 Storage rule checks pass |

After #25 and #26 merge, run `npm run firebase:deploy:rules` (owner's OK).

## Global Constraints

- Follow `COLLABORATION.md`: `git pull`, claim the area in `WORKING_ON.md` first, work on a branch named `LEADEPC346/<task>`, open a PR into `main`, and merge the same day.
- Before any PR merges: `npx tsc --noEmit`, `npx eslint src` (0 errors), `npm run build`, and every suite CI runs. Add `npm run test:rules` when `firestore.rules` or data writes change.
- **Owner's OK in chat first** for: a rules or index deploy, deleting live data, DNS changes, Firebase console security settings, any change under `/console`, and anything outward-facing.
- The repo is public, so no secret ever enters git. Secret values are typed by the owner into `firebase apphosting:secrets:set`; Claude never sees them.
- GoDaddy MX records and the SPF TXT stay. SPF is only ever *extended*, never replaced.
- **The nightly job has exactly one caller at any time.** Vercel Cron is removed on the same day Cloud Scheduler is resumed.
- Vercel stays serving `dynasty-estates.vercel.app` until App Hosting passes the smoke test on the domain. It is the rollback.
- App Hosting region: `us-central1`, next to Firestore `nam5`.

## Review Focus

1. **The nightly job runs twice** (Vercel Cron plus Cloud Scheduler), so every alert and report goes out twice. Expect one entry a day in `platform_config/nightly` and `console_events`. The check is in Task 2.6 step 6.
2. **Public build settings missing at BUILD on App Hosting** leave Firebase switched off, and the catalogue shows empty without an error. Expect the home page to list the example homes. Checked by the smoke test in Task 2.4.
3. **Links and canonical URLs still point at vercel.app after cutover** (sitemap, e-mail links, Open Graph). `NEXT_PUBLIC_SITE_URL` must be set for BUILD in `apphosting.yaml`. The check is in Task 2.6 step 7.
4. **Google sign-in fails on the new host** because the domain is missing from Auth's authorised domains, or the CSP report-only header flags it. Checked by the smoke test (Tasks 2.4 and 2.6).
5. **The nightly job is cut off part-way** by the Cloud Run request timeout or the Scheduler attempt deadline. Expect every step to report a result in `console_events`. The check is in Task 2.5 step 3.

---

## Phase 0 — Set up this machine and get a baseline (Claude, with owner; today)

### Task 0.1: Connect the Firebase and GitHub MCP servers

- [ ] **Step 1:** In PowerShell, set the two user environment variables: `GITHUB_PERSONAL_ACCESS_TOKEN` and `MCP_TIMEOUT` = `120000`. The third argument of `SetEnvironmentVariable` is always the string `"User"`.
- [ ] **Step 2:** Fully quit the Claude desktop app (tray → Quit), then reopen it.
- [ ] **Step 3:** Verify. A `ToolSearch` for `firebase` and for `github` each returns tools. `firebase_get_project` (or its equivalent) returns `dynasty-estates`.

### Task 0.2: Workspace on LEADEPC346

- [x] **Step 1:** In the repo, run `npm ci`. Expected: it completes with no errors. ✅ *Done 4 Dec.*
- [ ] **Step 2:** The owner copies `.env.local` and `TEST_ACCOUNTS.md` into the repo root directly, never through git. Check that `git status` does not list either file.
- [ ] **Step 3:** Run `npm run dev`. Expected: `http://localhost:3000` shows the example listings, and signing in with this machine's developer account works.
- [x] **Step 4:** Claim the go-live work in `WORKING_ON.md` (`LEADEPC346 | LEADEPC346/go-live | hosting, deploy docs, apphosting.yaml | 2026-12-04`). Ask the owner whether to drop the stale `ALET-ELIZE/dark-hero-text` claim (20 Nov). ✅ *Done 4 Dec (PR #23).*

### Task 0.3: Do the live rules match `main`?

- [x] **Step 1:** Run `npm run firebase:deploy:rules -- --dry-run` and `npm run firebase:deploy:storage -- --dry-run`. Expected: both pass, and the rule tests pass first (186 Firestore checks, 28 Storage). ✅ *Done 4 Dec: rules, storage and indexes dry runs pass.*
- [x] **Step 2:** Compare the live rules with `main`, using `/console/firebase` as the developer account. Its rules comparison panel reads live against GitHub. Record either "live = main" or "live is behind" for Firestore and for Storage. This feeds Task 1.1. ✅ *Done 4 Dec via the Rules API: live = main (deployed 29 Nov).*

### Task 0.4: Commit this plan, and bring the tracker up to date

- [x] **Step 1:** Open a PR from branch `LEADEPC346/go-live-plan` with this file and the `WORKING_ON.md` claim. ✅ *PR #23.*
- [x] **Step 2 (owner's OK):** In the Go-Live Tracker, record PRs #1–#10 and #12–#22 as merged (set those sub-tasks done), and record #11 as still open. Change 2.17's sub-tasks from Vercel to App Hosting, and record decision 7 as "Decided: Firebase App Hosting (owner, 4 Dec 2026)". Add an update entry. ✅ *Done 4 Dec.*

---

## Phase 1 — Close the exposure (owner or Divan acts; Claude checks each step)

### Task 1.1: Deploy the rules if live is behind

- [x] **Step 1 (owner's OK):** If Task 0.3 found live behind, run `npm run firebase:deploy:rules` and then `npm run firebase:deploy:storage`. ✅ *Not needed: live = main.*
- [ ] **Step 2:** Check that `/console/firebase` shows live = `main`. Then open the agent applications inbox and admin moderation on the live site: no load error.

### Task 1.2: Merge #11 (secrets tidy-up)

- [ ] **Step 1:** The owner sets `MAIL_LINK_SECRET` (random, at least 16 characters) in Vercel for Production and Preview, because Vercel still serves until cutover. They also run `firebase apphosting:secrets:set MAIL_LINK_SECRET` with the **same value**, so links already sent keep working after the move.
- [ ] **Step 2:** Update #11 with `main` and check CI is green, then merge it. Check: `/api/platform/build` shows the new commit, and an unsubscribe link from a test e-mail still works.

### Task 1.3: Firebase console security (owner, with Claude in the browser pane)

- [ ] **Step 1:** Delete the four retired `demo.*@dynastyestates-demo.com` accounts (Auth → Users).
- [ ] **Step 2:** Turn on multi-factor sign-in with an authenticator app (TOTP). This needs the free upgrade to Identity Platform. Then enrol the developer and admin accounts. The code that *requires* a second factor for console and admin is tracker 1.4's remaining sub-task, and goes to Claude as a PR.
- [ ] **Step 3:** Turn on point-in-time recovery: `gcloud firestore databases update --database="(default)" --enable-pitr --project dynasty-estates`.
- [ ] **Step 4:** Create the daily backup schedule: `gcloud firestore backups schedules create --database="(default)" --recurrence=daily --retention=14d --project dynasty-estates`. gcloud is currently signed in to another project, so run `gcloud auth login` first if needed.
- [ ] **Step 5:** Turn on Storage soft delete for the `dynasty-estates.firebasestorage.app` bucket (7 days or more).
- [ ] **Step 6:** Prune Auth's authorised domains to `localhost`, `dynasty-estates.firebaseapp.com`, `dynasty-estates.web.app` and `dynasty-estates.vercel.app`, then the App Hosting and custom domains as they arrive. Remove the trycloudflare entries.
- [ ] **Step 7:** Restore test: restore one collection from the backup into a scratch database, then delete the scratch database. Record it in `docs/RESTORE.md`.

### Task 1.4: Protect `main` (Divan, repo admin)

- [ ] **Step 1:** Divan adds a branch ruleset on `main`: require a PR, require the CI check `Lint, Typecheck & Automated Domain Tests`, and block force-pushes.
- [ ] **Step 2:** Check that a direct `git push origin main` from this machine is refused.

### Task 1.5: Live data clean-up (owner's OK)

- [ ] **Step 1:** Run `node scripts/strip-owner-emails.mjs` (a dry run). Read its list with the owner.
- [ ] **Step 2:** Run it again with `--apply`. Check that no `properties` document has `ownerEmail` any more.

---

## Phase 2 — Go live on Firebase App Hosting at dynastyestates.co.za

### Task 2.1: Make the app host-neutral (PR `LEADEPC346/app-hosting-ready`)

**Files:**
- Modify: `src/lib/server/firebase-admin.ts`. With no `FIREBASE_SERVICE_ACCOUNT` or `FIREBASE_SERVICE_ACCOUNT_PATH` set and running on Google Cloud (`K_SERVICE` is set), initialise with `applicationDefault()`. The key paths for local and Vercel stay as they are.
- Modify: `next.config.ts`. `buildSha()` reads `VERCEL_GIT_COMMIT_SHA`, then whatever commit variable the App Hosting build exposes (check the first build log), then `git rev-parse HEAD`, else `"unknown"`. `NEXT_PUBLIC_BUILD_ENV` reads `VERCEL_ENV`, then `"app-hosting"` when built there, and otherwise stays as it is now.
- Modify: `apphosting.yaml`.
  - Add `NEXT_PUBLIC_SITE_URL: https://dynastyestates.co.za` for BUILD and RUNTIME.
  - Add these secrets, RUNTIME only: `CRON_SECRET`, `MAIL_LINK_SECRET`, `BREVO_API_KEY`, `GITHUB_TOKEN`.
  - Add the values `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`, `MAIL_ALERTS_TO`.
  - Keep `runConfig`, with `minInstances` set by decision A (below).
- Modify: `src/lib/server/platform-checks.ts`. The fix text in the go-live checks names App Hosting and Secret Manager instead of Vercel.
- Modify: `src/app/api/cron/nightly/route.ts`. Header comment only: called by Cloud Scheduler with the same Bearer `CRON_SECRET`.
- Modify docs: `DEPLOYMENT.md`, `docs/DEPLOYMENT.md` (deploy = merge to `main` → App Hosting rollout; rollback = `firebase apphosting:rollouts:create dynasty-estates --git-commit <sha>`), `COLLABORATION.md` (no Vercel previews), `README.md`, `docs/ARCHITECTURE.md`, `.env.example`.
- `vercel.json` is **not** changed here. Its cron goes in Task 2.6.

- [x] **Step 1:** Make the changes above. ✅ *PR #24.*
- [x] **Step 2:** Run `npx tsc --noEmit && npx eslint src && npm run build`. Expected: 0 errors, and the build completes. ✅ *tsc 0, eslint 0 errors, build passes.*
- [ ] **Step 3:** Run `npm run dev` with `FIREBASE_SERVICE_ACCOUNT_PATH` set. `/console` health shows the admin SDK connected, so the key path still works locally.
- [x] **Step 4:** Open the PR, wait for CI green, and merge. Vercel keeps working: its env still has `FIREBASE_SERVICE_ACCOUNT`. ✅ *Merged 4 Dec 15:12 UTC (#24, 93105b9); live on Vercel within a minute, site checked.*

### Task 2.2: Secrets in Secret Manager (owner types the values)

- [ ] **Step 1:** For each of `CRON_SECRET`, `MAIL_LINK_SECRET` (done in 1.2), `BREVO_API_KEY` and `GITHUB_TOKEN`, run `firebase apphosting:secrets:set <NAME> --project dynasty-estates`. Use the same values as Vercel, so existing e-mail links and tokens keep working.
- [ ] **Step 2:** After the backend exists (Task 2.3), run `firebase apphosting:secrets:grantaccess <NAME> --backend dynasty-estates --project dynasty-estates` for each.

### Task 2.3: Create the App Hosting backend

- [ ] **Step 1 (Divan):** Approve installing the Firebase App Hosting GitHub app on `Divanvj/Dynasty-Estates`. It is offered during step 2.
- [ ] **Step 2:** Run `firebase apphosting:backends:create --backend dynasty-estates --primary-region us-central1 --app 1:920857909750:web:735ee5e3ec241057830fd7 --root-dir / --project dynasty-estates`. Connect it to GitHub `Divanvj/Dynasty-Estates`, live branch `main`, with automatic rollouts on.
  *Fallback if the GitHub connection waits:* `firebase deploy --only apphosting --project dynasty-estates` from a clean checkout of `main`.
- [ ] **Step 3:** Watch the first rollout with `firebase apphosting:rollouts:list dynasty-estates`. If the build log says Node 24 is unsupported, set `engines.node` to `"22.x"` in a follow-up PR (firebase-admin needs 22 or later; CI stays on 24).
- [ ] **Step 4:** Add the backend's `*.hosted.app` host to Auth's authorised domains, for the smoke test.

### Task 2.4: Smoke test on the `*.hosted.app` URL (Claude in the browser pane)

- [ ] **Step 1:** Check each of these and record the result in the PR:
  - `/api/platform/build` gives `main`'s commit, with `env` = `app-hosting`.
  - The home page lists the example homes.
  - `/search` renders results in the HTML.
  - A property page loads its photos through `/_next/image`.
  - Signing in works with e-mail and with Google.
  - `/console` health shows the admin SDK connected.
  - A test enquiry appears in `mail_log` as `sent`.
  - The console has no CSP report-only violations.
- [ ] **Step 2:** Fix any failure in a PR before Task 2.6. Vercel is untouched, so nothing public has changed.

### Task 2.5: Cloud Scheduler job for the nightly run (created paused)

- [ ] **Step 1:** Run `gcloud scheduler jobs create http dynasty-nightly --project dynasty-estates --location us-central1 --schedule "0 0 * * *" --time-zone UTC --uri https://dynastyestates.co.za/api/cron/nightly --http-method GET --headers "Authorization=Bearer <CRON_SECRET>" --attempt-deadline 300s`. The owner types the secret.
- [ ] **Step 2:** Run `gcloud scheduler jobs pause dynasty-nightly --location us-central1`.
- [ ] **Step 3:** One manual run against the `*.hosted.app` URL (a temporary job, or a `curl` with the header from the owner's terminal). Check that every step reports in `console_events` and none timed out. If one did, raise the route's limit or the App Hosting request timeout in the same PR as Task 2.1's follow-up.

### Task 2.6: Domain cutover (owner at GoDaddy; Claude guides and checks)

- [ ] **Step 1 (the day before):** In GoDaddy, set the TTL of the `@` and `www` records to 600 seconds.
- [ ] **Step 2:** In the Firebase console (App Hosting → `dynasty-estates` → Settings → Domains), add `dynastyestates.co.za`, then `www.dynastyestates.co.za` as a redirect to the apex. Note the DNS records it lists.
- [ ] **Step 3 (owner's OK):** In GoDaddy DNS:
  - remove domain forwarding and parking;
  - delete the `A 15.197.148.33` and `A 3.33.130.190` records, and the `www` CNAME;
  - add exactly the A, TXT and ACME CNAME records App Hosting listed;
  - **leave the MX records and the SPF TXT as they are.**
- [ ] **Step 4:** Wait until the App Hosting domain shows Connected and its certificate is issued. Check from outside with `nslookup dynastyestates.co.za 8.8.8.8` and `curl -I https://dynastyestates.co.za`, and confirm `nslookup -type=MX` is unchanged.
- [ ] **Step 5:** Add `dynastyestates.co.za` and `www.dynastyestates.co.za` to Auth's authorised domains.
- [ ] **Step 6 — one nightly caller:**
  - Run `gcloud scheduler jobs resume dynasty-nightly --location us-central1`.
  - Merge a PR that removes the `crons` entry from `vercel.json`, and remove `CRON_SECRET` from Vercel the same day.
  - The next morning, check `platform_config/nightly` shows exactly one run.
- [ ] **Step 7:** Repeat Task 2.4's checklist on `https://dynastyestates.co.za`. Also check that the page source's canonical URL, `/sitemap.xml` and the link in a fresh e-mail all use `https://dynastyestates.co.za`.
- [ ] **Step 8 (needs Divan's Vercel login):** In Vercel, redirect `dynasty-estates.vercel.app` to `https://dynastyestates.co.za`. Leave the project in place for 2 weeks as a rollback, then disconnect it from GitHub so pushes stop building there.

### Task 2.7: E-mail from the domain

- [ ] **Step 1:** In Brevo, add the sending domain `dynastyestates.co.za`. Add its DKIM and DMARC records in GoDaddy, and **extend** SPF to `v=spf1 include:secureserver.net include:<Brevo's include> -all`. There must be only one SPF record.
- [ ] **Step 2:** In GoDaddy email, create `enquiries@dynastyestates.co.za`, forwarding to `info@`.
- [ ] **Step 3:** Set `MAIL_FROM_EMAIL=enquiries@dynastyestates.co.za` in `apphosting.yaml` (PR). Send a test from `/console/email`. Check that the received message shows `spf=pass dkim=pass dmarc=pass`.

### Task 2.8: Google Search Console

- [ ] **Step 1:** Add a Domain property and verify it with the TXT record in GoDaddy.
- [ ] **Step 2:** Submit `https://dynastyestates.co.za/sitemap.xml`. Expected: it is read with no errors.

---

## Phase 3 — Engineering health and launch blockers (Claude, one PR per item, in this order)

The tracker items keep their own sub-tasks and "done when" lines. Each one follows the routine in `docs/HANDOVER.md`.

- [ ] **3.1 Console after the move (owner's OK for `/console`):** the Deploys panel lists App Hosting rollouts (App Hosting API, read-only) instead of the Vercel API. Drop `VERCEL_*` from `platform-checks.ts`.
- [ ] **3.2 Tracker 1.4 (code):** require a second factor for console and admin routes.
- [ ] **3.3 Tracker 2.7 + 2.14:** listing schema in the rules; server-set scores and moderation fields; the remaining rule tests. 🟡 *2.14 done in PR #25 (CI green); 2.7 not started (needs a signed-in check).*
- [ ] **3.4 Tracker 3.9:** the developer console for developers only.
- [x] **3.5 Tracker 2.8:** e-mail abuse controls. ✅ *PR #26, CI green; rules deploy after merge.*
- [ ] **3.6 Tracker 3.1 / 2.3:** finish `.env.example` (App Hosting edition), and check the conveyancing and Deeds Office fees.
- [ ] **3.7 Tracker 2.2:** real agents and figures in place of invented ones.
- [ ] **3.8 Tracker 2.21 (last sub-task) + 2.19:** the agent card on owner-listed homes, then funnel tracking.
- [ ] **3.9 Tracker 1.2 (last sub-task):** enforce the CSP once the domain has shown no reports for a week.
- [ ] **3.10 Tracker 2.1 (decision 4):** a staging Firebase project with its own App Hosting backend, from a `staging` branch. It replaces Vercel previews.

## Decisions needed

| # | Decision | Recommendation | Needed by |
|---|---|---|---|
| A | App Hosting `minInstances` | 1 at go-live (no cold starts for agents); 0 until then | Task 2.1 |
| B | Divan agrees to App Hosting and installs the GitHub app | — | Task 2.3 |
| C | OK to change `/console` (Deploys panel) | Yes, read-only rollouts panel | Phase 3.1 |
| 4 | Staging environment | A second Firebase project | Already overdue (1 Dec) |
| 5 | POPIA reviewer | Appoint now | Overdue (4 Dec) |
| 13 | Pilot suburbs and agencies | 2–3 metros, one agency segment | 15 Dec |
| 15 | Deleting an account: listings and records | Withdraw listings, delete personal details, keep what the law requires | 11 Dec |
