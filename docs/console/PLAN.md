# Developer console — plan

## Aurora Glass redesign (4 Dec 2026)

Design: [2026-12-04-console-aurora-design.md](../superpowers/specs/2026-12-04-console-aurora-design.md).
Part 1 (plan [2026-12-04-console-part1.md](../superpowers/plans/2026-12-04-console-part1.md)) is built:

- **Developers only.** The console now admits `developer: true` or `role: developer` accounts; admins and
  moderators use `/admin` (`src/lib/console-access.ts`, `src/lib/server/console-auth.ts`).
- **Look.** Aurora Glass theme (`src/app/console/aurora.css`), self-hosted Sora / Plus Jakarta Sans /
  JetBrains Mono, re-skinned kit (`_components/ui.tsx`), hand-drawn SVG charts (`_components/aurora-charts.tsx`).
- **Dashboard.** Health strip, then site health (uptime and go-live gauges, errors, speed, deploys, Firebase),
  People & Enquiries, Listings & views. Data from `/api/console/health-summary` (cached about 60 s, also
  feeds the bell) and `/api/console/dashboard`; counts only, no contact details.
- **Deploys** reads Firebase App Hosting rollouts instead of Vercel.

Part 2 (5 Dec 2026) is built:

- **Users** groups accounts as Buyers, Private listers, Agents, Staff and Developers, shows e-mail
  confirmed, two-step and sign-in method, and adds **Reset password**: Firebase's own reset link in a
  Dynasty e-mail (mail kind `password_reset`, `src/lib/server/password-reset.ts`), only for
  e-mail-and-password accounts with a real address, at most once per 5 minutes per account
  (`password_resets/{uid}`, server-only). The link is never shown in the console.
- **Enquiries & forms** (`/console/forms`, `src/lib/server/console-forms.ts`): listing enquiries,
  tenancy applications, support and package requests, agent applications. Counts, stages, average
  first reply, waiting over a day, oldest unanswered; the list shows the listing or agency only.
- **Event log** is one timeline grouped by day (`src/lib/server/console-events.ts`), now with App
  Hosting rollouts and commits on `main`, and filters for faults, people, listings, forms, deploys &
  maintenance and security. Enquirers' and support senders' e-mail addresses and support message text
  are no longer shown there.

Part 3 (5 Dec 2026, plan [2026-12-05-console-part3.md](../superpowers/plans/2026-12-05-console-part3.md)) is built:

- **Resolution Center** (`/console/issues`, `src/lib/server/console-issues.ts`, rules in `src/lib/issues.ts`):
  issues in the server-only collection `issues/{id}`, one per source item (id = source + hash of
  its reference). Raised automatically from unresolved error groups, failed nightly steps,
  integrity findings and support requests still "new" (date only; no message or sender), or
  opened by hand. Error, job and integrity issues reopen when seen again after being resolved;
  support issues close themselves once answered in /admin; "Won't fix" never reopens. The old
  Errors page is its "Site errors" tab (with the test error button). The bell adds issues
  assigned to you.
- **Maintenance** (`/console/maintenance`): tabs Site switches and Tools (the old pages; their
  routes redirect), Deploys & roll-back (App Hosting builds, roll back to an earlier finished
  build; needs **Firebase App Hosting Admin** on the backend's service account, otherwise the
  console says so), Nightly jobs (last result per step, Run now). The nightly jobs moved to
  `src/lib/server/nightly.ts`, shared by the scheduler route and Run now.
- **Two-step sign-in** (Firebase TOTP, already enabled on the project): set up at
  `/console/security` (developers) or `/auth/two-step` (anyone, for admins and moderators); the
  sign-in page asks for the code. The switch "require two-step" (`platform_config/security`,
  server-only, cached 30 s) makes `consoleRoute()` and `admin-auth.ts` refuse sessions without
  `firebase.sign_in_second_factor`; `/api/console/me` still answers, so the console shows the
  set-up screen. It can be turned on only from a session that used a code. Way back in:
  `node scripts/two-step-off.mjs --key <key.json> [--remove <email>]`; Users has "Remove" for a
  lost phone. Not covered: Firestore rules (admin pages that write straight to Firestore) do not
  check the second factor; that needs a rules change.
- **Testing note:** the custom-token sign-in used for password-free browser testing has no
  second factor, so it cannot use the console while two-step is required.

Part 4 (7 Dec 2026, design [2026-12-07-console-management-design.md](../superpowers/specs/2026-12-07-console-management-design.md)):
the console manages, not only shows (owner: "it feels like a viewer").

- **Owner decision on personal details:** developers may see enquiry messages and contact details,
  hidden until "Show personal details"; each view is recorded as `privacy.reveal`. `/admin` is unchanged.
- **4a Enquiries** (`/console/enquiries`, was "Enquiries & forms"; #37): a row opens a drawer. Per type:
  - listing enquiry: stage, remind the owner (`enquiry_nudge`, once a day), spam;
  - application: status, with the ID number masked;
  - support: reply by e-mail (`support_reply`), status;
  - package: invoiced / paid, activate an agent plan;
  - agent application: verify / turn down (`lib/server/practitioner-decision.ts`, shared with `/admin/agents`).

  Team notes are kept in the server-only `enquiry_notes`.
- **Plan limits (tracker 2.15, #36):**
  - The plan rules are in `lib/agent-plans.ts`, and `agent_plans/{uid}` is written by the server only.
  - Verified agents are on Discovery (3 live listings) unless an admin sets a plan; approval refuses a listing beyond the plan.
  - Rules: a verified agent may start a listing (deployed 7 Dec).
- **4b Users** (#38, #39): an account drawer with:
  - activity (listings, enquiries, applications, support, saved searches) and plan;
  - rename, confirm the e-mail, set the plan;
  - **Invite staff** (`staff_invite`);
  - **Delete account** (decision 15, `lib/server/account-deletion.ts`, typed e-mail confirmation, refused for yourself and staff; `deleted_accounts/{uid}` records progress).
- **4c Listings** (`/console/listings`, #40):
  - every listing, filtered and searchable, with 30-day views, saves and contact clicks;
  - approve / needs changes / reject (`lib/server/moderation-decision.ts`, shared with `/admin/moderation`, plan check included);
  - take out of search, archive, restore as a draft, example on/off;
  - delete (typed title; fingerprints, stats and an unused home record go; enquiries stay).
- **Testing:** server code runs end to end on the Auth and Firestore emulators with a small Node
  loader (maps `@/`, `server-only`, `next/server`; needs `--experimental-transform-types`). See
  `docs/HANDOVER.md`.

Still to build: 4d (one-click integrity fixes, resend failed e-mails), then part 5 (Finance, once
payments exist). The tables below describe the original console; where they say "admin" or
"Vercel", the notes above win.

Owner request (2026-11-09): a developer/admin console like the Credicore
Control Center, with a new **developer** role, showing overall app health.
Build everything that works on the Spark plan; show Blaze-only parts as locked
with the reason.

## Decisions

| Question | Decision |
| --- | --- |
| Where | Same app, `/console` route. One repo, one deploy. Site header and tab bar hidden there. |
| Who | `role` claim `developer` or `admin`. Owner's own account (`dev@tricore.enterprises`) gets `developer`. |
| Theme | Always dark (`.dark` scoped to the console root). |
| `/admin` | Unchanged. The console links to it; moderation stays there. |
| Data access | All console data goes through server route handlers using `firebase-admin`, after verifying the caller's ID token and claim. No Firestore rule grants a developer anything, so **no rules deploy is needed**. |
| New collections | `app_errors`, `app_error_groups`, `web_vitals`, `console_events`, `platform_config`. Server-only (admin SDK); clients have no rule, so default deny. |
| Credentials | `FIREBASE_SERVICE_ACCOUNT` (JSON or base64) on Vercel and in `.env.local` (`node scripts/key-to-env.mjs <key.json>`). A key-file path is no longer read (audit item 2.12). |
| Dependency | `firebase-admin` moves from devDependencies to dependencies (server routes need it at runtime). No new packages. |

## Sections

| Group | Page | Source |
| --- | --- | --- |
| Overview | Dashboard `/console` | Needs-attention strip; tiles Users · Listings · Activity · Queues · Errors · Platform; Daily/Weekly/Monthly vs previous period |
| Overview | Go-live `/console/go-live` | Computed checklist: Blaze/Storage, rules & index drift, env, authorised domains, production behind main, public test passwords, IAM |
| Monitoring | Errors `/console/errors` | `app_errors` grouped by fingerprint; resolve/reopen; send test error |
| Monitoring | Performance `/console/performance` | `web_vitals` p75 per metric and route |
| Monitoring | Event log `/console/events` | Categorised merge of auth, listings, enquiries, applications, support, audit_logs, console_events, app_errors, GitHub commits |
| Platform | Deploys & code `/console/deploys` | Build SHA (build-time env), GitHub main/CI/compare, WORKING_ON claims, optional Vercel API |
| Platform | Firebase `/console/firebase` | Deployed rules vs repo (normalised), indexes vs `firestore.indexes.json`, auth providers, authorised domains, collection sizes, blocked services |
| Platform | Data integrity `/console/integrity` | On-demand scans (orphans, missing profiles, claim/profile mismatch, stale drafts) |
| Operations | Users & roles `/console/users` | Auth users, claims, providers, sign-ins; change role, revoke sessions, disable; test-account health |
| Operations | Flags & maintenance `/console/flags` | `platform_config/site`; maintenance banner; feature switches read by the site |
| Operations | Tools `/console/tools` | Health check, CSV export, revalidate pages, test error |

## Telemetry added to the site

- `instrumentation.ts` `onRequestError` → server errors into `app_errors`.
- `TelemetryReporter` client component → `window.onerror`, unhandled rejections, `useReportWebVitals` → `/api/telemetry/*`.
- `error.tsx` and new `global-error.tsx` report the boundary error.
- `MaintenanceBanner` reads `/api/platform/status`.

## Blaze (on since 2026-11-12)

- Cloud Storage (listing photos) and storage rules: done; go-live checks the bucket and that its rules match main.
- Nightly jobs (Vercel Cron → `/api/cron/nightly`, needs `CRON_SECRET`): health probes, integrity scan, stats retention; results in the event log. Alert e-mails: waiting on an e-mail provider.
- Budget alerts: owner (Google Cloud billing).
- `/console/flags` also switches the listing photo checks and phone sign-in.

Not Blaze, but needs a grant: Firestore usage charts need the **Monitoring
Viewer** IAM role on the Admin SDK service account (currently 403).

## Status (2026-11-10)

Built and merged. Checked on the local dev server, signed in as the test admin:
dashboard figures, go-live checks, Firebase (rules match, indexes ready),
deploys (GitHub), event log, integrity scan, users list, a test error stored
and resolved, a health check, and a site switch saved, read back through
`/api/platform/status`, shown on `/ai-search`, and switched back on. Phone width
(375px) has no horizontal overflow and the menu drawer opens.

Not yet checked: a session with the `developer` claim (none exists yet), the
role-change and disable actions (not run, to avoid changing live accounts),
CSV export download, and anything on production (not deployed).

## Owner actions

1. ~~Create the developer account~~ — done 2026-11-10 (`dev@tricore.enterprises`).
2. Add `FIREBASE_SERVICE_ACCOUNT` (the key JSON) to Vercel → Production, then
   deploy: `npx --yes vercel@65.2.0 deploy --prod --yes`.
3. Optional: `GITHUB_TOKEN` (higher rate limit), `VERCEL_TOKEN` (deploy list).
4. Optional: grant the service account **Monitoring Viewer** in Google Cloud IAM.
5. ~~Rotate the test-account passwords~~ — the four shared test accounts were
   disabled on 2026-11-10 and the files holding their passwords removed. Testing
   uses developer accounts that switch role (`/api/console/test-role`, the
   "Developer" pill on the site, "Use the site as" in the console sidebar). The
   go-live checklist turns red if any old account is re-enabled.
