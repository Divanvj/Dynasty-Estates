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

Still to build: part 3 (Resolution Center, Maintenance, two-step enforcement), part 4 (Finance shell,
once payments exist). The tables below describe the original console; where they say "admin" or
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
