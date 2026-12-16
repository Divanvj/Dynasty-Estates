# Dynasty Estates: threat model, as built

**Version 2.0, 9 December 2026** (tracker 3.11). Version 1.0 (September 2026, Phase 0) described intended controls. This version is checked against what runs on https://dynastyestates.co.za: Firebase App Hosting, Firestore, Auth, Storage, the developer console and the server routes in `src/app/api/`. Each open risk names its tracker item.

## 1. What we protect

| Asset | Where | Who may read it |
| --- | --- | --- |
| Accounts and roles | Firebase Auth (custom claims `role`, `developer`) | The person; the console (developers) |
| Profiles (name, e-mail, phone) | `users/{uid}` | The person; the console |
| Enquiries, tenancy applications (ID numbers, income) | `inquiries`, `applications` | Sender, listing owner, agency principal; console with "Show", each view recorded |
| Listings, drafts | `properties` | Public when Published / Under offer / Sold / Rented; drafts only by the owner |
| Photos, floor plans | Cloud Storage, under the owner's folder | Public once the listing is |
| E-mail log, failed e-mails kept for a resend | `mail_log`, `mail_retry` (#46) | Server only (console) |
| Secrets | Secret Manager via `apphosting.yaml`; `.env.local` locally (git-ignored) | Server only |

**Trust boundaries:**
- the browser and Firestore or Storage, guarded by `firestore.rules` and `storage.rules`;
- the browser and the server routes, guarded by an ID token checked with `verifyIdToken(token, true)` (revocation checked);
- the server and Google or Brevo (service account and API keys);
- the public GitHub repository (anything committed is public).

## 2. STRIDE, as built

| Threat | Controls in place | Open |
| --- | --- | --- |
| **Spoofing**: someone posing as an agent, a staff member or another user | Agents are verified against the PPRA register before their listings can go live (`practitioner-decision.ts`); unverified agents are refused by `approvalRefusal`. E-mail must be confirmed before enquiry e-mails are sent (2.8). Authenticator-app two-step exists for console roles (#32). The demo accounts are deleted. Sessions are revoked on any role change. | Two-step is optional ("require" switch off), so a developer account protected by a password alone can switch to admin (1.4). Developer test accounts live on the production project with real role switching (2.1: local development now runs on the emulators, #48; removing the accounts needs the owner). |
| **Tampering**: editing someone else's listing, forging scores or moderation fields | Rules allow writes only by the owner and only to allowed status moves; moderation and the console use server routes with the Admin SDK. The rules allow-list the fields the wizard writes, with types and sizes; the score, star rating, moderation, cover and sale fields are the server's; photos must come from the lister's own folder; a sold or let home cannot be moved back (2.7, merged 16 Dec 2026). 366 rule checks run in CI. | 2.7 takes effect once its rules are deployed (owner's OK). The rules use most of Firestore's budget of 1,000 expressions per request on a full save; a new listing check must keep the rules tests' costliest save passing. |
| **Repudiation**: denying a moderation decision or a console action | `audit_logs` (append-only in the rules) for moderation; `console_events` for every console action, including each reveal of personal details. | Neither records the IP address or a before/after diff, which version 1.0 promised. That is acceptable for now: the actor, time and summary are recorded. Revisit with the POPIA reviewer (2.4). |
| **Information disclosure**: harvesting contact details, reading drafts or applications | Owner e-mails removed from listings (4 Dec). Applications are readable only by applicant, owner and principal. Console personal details are hidden until "Show" and logged. The data export and deletion flows (#21, #44) give people their own data only. Unsubscribe links are signed (`MAIL_LINK_SECRET`). | Floor plans and PDFs are published with their metadata, and photo metadata is removed only in the browser, so a modified client could upload a photo with GPS data (2.6). The privacy notice now says this honestly (#44). |
| **Denial of service and cost**: floods of enquiries, telemetry, uploads; runaway nightly job | Daily e-mail quotas per sender and recipient (2.8). Size caps on telemetry payloads. 10 MB per upload, with content types fixed in `storage.rules`. Per-instance rate limits on the public routes (`allowRequest`). | The rate limiter is per server instance only (2.9); App Check is not on (2.9). The nightly job has no time budget (2.11). There are no uptime or budget alerts (2.11, owner). |
| **Elevation of privilege**: a buyer becoming admin | Roles live only in custom claims set by server code. The console requires the `developer` claim (`consoleRoleFor`, tested in CI). Admin routes check the claim on a revocation-checked token. `/api/cron/nightly` requires `CRON_SECRET`. | See Spoofing: a stolen developer password is the shortest path to admin (1.4, 2.1). |

## 3. Web and platform hardening, checked live on 9 Dec 2026

**In place:**
- `X-Frame-Options: SAMEORIGIN`;
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: strict-origin-when-cross-origin`;
- a `Permissions-Policy`;
- `Cross-Origin-Opener-Policy: same-origin-allow-popups`;
- JSON-LD escaped everywhere (1.2);
- a Content-Security-Policy in **report-only** mode. The change that enforces it, adds `Strict-Transport-Security: max-age=31536000`, removes the Vercel hosts and publishes `/.well-known/security.txt` is written and checked on a local production build, waiting for the owner to merge it (1.2, 3.12). Anything the enforced policy blocks is reported to `/console/errors` as a `ContentSecurityPolicy` error.

**Open:**
- **CSP not enforced.** Enforce it on or after 11 Dec (1.2). At the same time, remove the retired Vercel hosts (`vercel.live`, `vercel.com`) it still allows.
- **No `Strict-Transport-Security` header.** Version 1.0 claimed HSTS, but App Hosting does not add it. Add `max-age=31536000` (with `includeSubDomains` only after checking every subdomain serves HTTPS) in the same change (3.12).
- **No `/.well-known/security.txt` and no published address for reporting a vulnerability** (3.12).
- **No automatic dependency alerts on the public repository:** turn on Dependabot alerts and security updates (3.12, Divan as repo admin).
- **`main` can still be pushed to directly** (1.9, Divan).

## 4. Secrets and the public repository

**In place:**
- Secrets are in Secret Manager, read by the App Hosting backend's own service account.
- No key file is read from a path (2.12).
- `.env.local` and the key JSONs are git-ignored.
- The demo accounts whose passwords are in git history are deleted.
- Local development needs no live key (#48).

**Open:**
- The owner should grant the roll-back role and run `firebase login --reauth` (n29).
- Rotate any key that was ever pasted into a chat, issue or commit.

## 5. POPIA safeguards (summary; the legal review is 2.4)

| What version 1.0 said | As built |
| --- | --- |
| TLS 1.3 with HSTS | TLS through Google's front end; **HSTS missing** (3.12) |
| AES-256 at rest | Google-managed encryption at rest (Firestore, Storage) |
| EXIF stripped before storage | Photos re-encoded in the browser (metadata dropped); floor plans and PDFs as uploaded; server-side checking is 2.6 |
| Self-service access and correction | "Download your data" (#21); profile editing |
| Automated deletion with anonymised history | "Delete my account" (#44) and console deletion (#39): listings withdrawn, personal details deleted, records anonymised; retention schedule waits for the reviewer (2.5) |
| Information Officer | The owner (decision 5); the name goes into the notice (2.4) |
| Consent recorded | Not yet (2.4) |

## 6. Open risks and where they are tracked

| Risk | Severity | Tracker |
| --- | --- | --- |
| Password-only developer accounts can become admin | High | 1.4 (require two-step), 2.1 (test accounts off live) |
| Listing fields not allow-listed in the rules (fixed in code; rules not yet deployed) | High | 2.7 |
| CSP report-only; no HSTS (fixed in code; waiting to merge) | Medium | 1.2, 3.12 |
| Per-instance rate limiting, no App Check | Medium | 2.9 |
| Upload metadata not checked on the server | Medium | 2.6 |
| No dependency alerts; no security contact | Medium | 3.12 |
| Direct pushes to `main` | Medium | 1.9 |
| No uptime or budget alerts; nightly job without time budget | Medium | 2.11 |
| Audit trail without IP or diff | Low | 2.4 (with the reviewer) |
