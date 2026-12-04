# Dynasty Estates - Production Deployment Guide & Operations Manual

**Organisation:** Tricore Enterprises  
**Platform:** Dynasty Estates  
**Version:** 1.0  
**Phase:** 0 - Architecture & Phase 14 Baseline  
**Date:** September 2026  

---

## 0. Firebase App Hosting (live since 4 Dec 2026)

Decided by the owner on 4 Dec 2026: the site leaves Vercel for **Firebase App Hosting** and goes live at
`https://dynastyestates.co.za`. Classic Firebase Hosting serves static files only and cannot run this
server-rendered app. The full order of work is Phase 2 of
[the execution plan](superpowers/plans/2026-12-04-phase-0-3-execution-plan.md). Until the cutover, Vercel
served the site; sections 3 and 4 below describe Vercel and are kept until it is retired.

**State on 4 Dec 2026:** backend live (Node 24), secrets set and granted, `dynastyestates.co.za`
and `www` (301 to the apex) added with Google-issued certificates, both on Firebase Auth's
authorised domains. GoDaddy: `A @` and `A www` → `35.219.200.12`, two `fah-claim` TXT records and an
`_acme-challenge_…` CNAME; MX, SPF, DMARC and the Brevo records unchanged. Nightly job moved from
Vercel Cron to Cloud Scheduler `dynasty-nightly`.

| Piece | On App Hosting |
| --- | --- |
| Backend | `dynasty-estates`, region `us-central1` (next to Firestore `nam5`), builds from GitHub `main` |
| Settings | `apphosting.yaml`: public values inline, private ones as Cloud Secret Manager secrets |
| Admin SDK | No key file: the backend's own service account (`src/lib/server/firebase-admin.ts`) |
| Nightly job | Cloud Scheduler job `dynasty-nightly` → `GET /api/cron/nightly` with `Authorization: Bearer $CRON_SECRET`, 00:00 UTC |
| Domain | GoDaddy DNS. Only the website records change; MX and SPF for the `info@` mailbox stay |

**Secrets** (the owner types each value at a hidden prompt; use the same values as Vercel so e-mail links
already sent keep working):

```bash
firebase apphosting:secrets:set CRON_SECRET --project dynasty-estates
firebase apphosting:secrets:set MAIL_LINK_SECRET --project dynasty-estates
firebase apphosting:secrets:set BREVO_API_KEY --project dynasty-estates
firebase apphosting:secrets:set MAIL_FROM_EMAIL --project dynasty-estates
firebase apphosting:secrets:set MAIL_ALERTS_TO --project dynasty-estates
# after the backend exists, for each name:
firebase apphosting:secrets:grantaccess <NAME> --backend dynasty-estates --project dynasty-estates
```

Every secret `apphosting.yaml` names must exist before a rollout, or the rollout fails.

**Backend** (Divan approves the Firebase App Hosting GitHub app on the repository during this step):

```bash
firebase apphosting:backends:create --backend dynasty-estates --primary-region us-central1 \
  --app 1:920857909750:web:735ee5e3ec241057830fd7 --root-dir / --project dynasty-estates
```

If the console's go-live page says the Admin SDK cannot read something, grant the backend's service account
the missing role in Google Cloud IAM (Firebase Authentication Admin, Cloud Datastore User, Firebase Rules
Viewer, Storage Object Admin, Monitoring Viewer).

**Nightly job** (created paused; resumed on the day Vercel Cron is removed, never both):

```bash
gcloud scheduler jobs create http dynasty-nightly --project dynasty-estates --location us-central1 \
  --schedule "0 0 * * *" --time-zone UTC --uri https://dynastyestates.co.za/api/cron/nightly \
  --http-method GET --headers "Authorization=Bearer <CRON_SECRET>" --attempt-deadline 300s
gcloud scheduler jobs pause dynasty-nightly --project dynasty-estates --location us-central1
```

**Monitoring (set up 4 Dec 2026, read by the developer console's dashboard).**

| Piece | Setting |
| --- | --- |
| Uptime check | `dynastyestates-home-yHzg224wplM`: `GET https://dynastyestates.co.za/` every 5 minutes from USA, Europe and Asia-Pacific |
| Alert | Policy "Site down: dynastyestates.co.za" (`7478007070237319240`): e-mails `info@dynastyestates.co.za` when the check fails |
| Console read access | `firebase-app-hosting-compute@` and `firebase-adminsdk-fbsvc@` hold Monitoring Viewer, Firebase App Hosting Viewer and Cloud Datastore Viewer, so the console can read uptime, Firestore usage, rollouts, PITR and backups |

**Deploy and roll back.** A merge into `main` starts a rollout. To roll back, run
`firebase apphosting:rollouts:create dynasty-estates --git-commit <sha> --project dynasty-estates` with the
last good commit. `GET /api/platform/build` reports the live commit and `env: "app-hosting"`.

## 1. Hosting Architecture & Prerequisites

- **Web Frontend**: Vercel or cloud container running Next.js App Router (Node.js 20+ runtime).
- **Primary Database**: PostgreSQL / Supabase / Google Cloud Firestore with Row-Level Security.
- **Storage**: S3-compatible or Cloud Storage bucket with CDN edge caching.
- **Domains & SSL**: Managed Cloudflare / Vercel DNS with automatic TLS 1.3 certificates.

---

## 2. Environment Variables Configuration

Copy `.env.example` to `.env.production` and configure:

```ini
# Next.js Application Environment
NEXT_PUBLIC_APP_URL="https://dynastyestates.co.za"
NODE_ENV="production"

# Database & Firebase / Supabase Configuration
NEXT_PUBLIC_FIREBASE_API_KEY="AIzaSy..."
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="dynasty-estates.firebaseapp.com"
NEXT_PUBLIC_FIREBASE_PROJECT_ID="dynasty-estates"
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="dynasty-estates.appspot.com"
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID="123456789"
NEXT_PUBLIC_FIREBASE_APP_ID="1:123456789:web:abcdef"

# Admin / Service Role Credentials (Server-Side Only - Never expose to client)
FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n..."
FIREBASE_ADMIN_CLIENT_EMAIL="admin@dynasty-estates.iam.gserviceaccount.com"

# Provider Integrations
NEXT_PUBLIC_MAPBOX_TOKEN="pk.eyJ1I..."
AI_CONCIERGE_API_KEY="sk-..."
```

---

## 3. Deployment Procedure

Every change reaches the live site through a pull request into `main`.

1. **Checks.** CI runs these on every pull request and every push to `main`; run them locally before opening one:
   ```bash
   npm run lint
   npx tsc --noEmit
   npm run build
   npm run test:rules            # Firestore rules, on the local emulator (needs Java 21)
   ```
   plus the unit tests in `tests/` (see `.github/workflows/ci.yml` for the full list).
2. **Web app.** Merge the pull request into `main`. Vercel builds and deploys every push to `main`, and every pull request gets a preview deployment first: check the preview before merging. Do not run `vercel --prod` from a laptop: it uploads the working folder, untracked files included, instead of what is on `main`.
3. **Firebase rules and indexes** (owner's OK first; needs the Firebase CLI login):
   ```bash
   npm run firebase:deploy:rules      # Firestore rules
   npm run firebase:deploy:indexes    # Firestore indexes
   npm run firebase:deploy:storage    # Storage rules
   ```
   These deploy only what is on `origin/main`, refuse if your copy differs, and run the matching rule tests first. Add `-- --dry-run` to check without deploying. Never run `firebase deploy` directly: it would deploy your working copy.
4. **Check.** `GET /api/platform/build` on the live site returns the commit that is live; open a listing and check its photos load.

---

## 4. Rollback Procedure

1. **Web app.** In the Vercel dashboard, promote the previous production deployment (Instant Rollback). Then revert the bad commit on `main` with a pull request, so the next push does not bring it back.
2. **Rules.** The Firebase console keeps each project's rules history, so a previous ruleset can be republished there at once. Then revert the rules change on `main` with a pull request, so the files and the live rules agree again.
3. **Data.** There is no way to roll back data yet: Firestore point-in-time recovery and scheduled backups are not switched on (audit item 1.8). Until they are, treat any bulk data change as permanent.
4. **Record it.** Add a dated note on what happened, why and what fixed it to the Go-Live Tracker's updates (or `docs/TO-DO.md`).

