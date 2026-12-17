# Dynasty Estates Deployment

See the formal deployment specification in [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

## Quick Deployment Steps
1. Run static checks: `npm run lint`
2. Compile build: `npm run build`
3. Deploy Firebase rules or indexes (owner's OK first; needs the Firebase CLI login): `npm run firebase:deploy:rules`
   (also `:indexes`, `:storage`; add `-- --dry-run` to check without deploying). These always deploy what is on
   `origin/main`, refuse if your copy differs, and run `npm run test:rules` before the rules. See `scripts/firebase-deploy.mjs`.
4. Deploy the web application: merge into `main`. Firebase App Hosting builds and rolls it out to
   `https://dynastyestates.co.za` (since 4 Dec 2026). Vercel still deploys `main` to
   `dynasty-estates.vercel.app` until it is retired.

The App Hosting set-up (secrets, backend, domain, nightly job, rollback) is in
[docs/DEPLOYMENT.md § 0](./docs/DEPLOYMENT.md#0-firebase-app-hosting-live-since-4-dec-2026).


## The showcase (Showcase Mode)

A private copy of the site for demoing Dynasty to estate agencies, at `https://showcase.dynastyestates.co.za`
(design: [docs/superpowers/specs/2026-12-17-showcase-design.md](./docs/superpowers/specs/2026-12-17-showcase-design.md)).
It is the same code from `main`, built with `NEXT_PUBLIC_SITE_MODE=showcase` against its **own** Firebase project,
`dynasty-showcase`. It shares no data with live. Its settings are in `apphosting.showcase.yaml`.

**How it stays private.**
- Every page needs a signed-in developer account, or one of the showcase cast while **Showcase Mode** is on
  (`/console/showcase` on the showcase). Everyone else sees a plain "Dynasty Showcase" page with a Sign in button.
- Search engines are told to stay out (`robots.txt` disallows everything, every response is `noindex`, the sitemap
  is empty), and the showcase never sends e-mail.
- The build and the server refuse to run if the showcase setting meets the live project, or the reverse.
- Turning Showcase Mode **off** stops new sign-ins at once. Anyone already inside keeps access for up to 8 hours
  (their pass is checked without reading the database on every page).

**Owner steps, in order** (Claude can run the commands once given access):

1. Create the Firebase project `dynasty-showcase` on the Blaze plan. Add a web app, then enable:
   - Authentication: e-mail and password;
   - Firestore (`nam5`);
   - Storage.

   Add Claude's machine account as an editor.
2. Fill the `TODO` values in `apphosting.showcase.yaml` from
   `npx firebase-tools apps:sdkconfig WEB --project dynasty-showcase`, and merge that.
3. Create the secrets. **Give them their own values, never live's.** `BREVO_API_KEY` holds a single `-`, and
   `SHOWCASE_GATE_SECRET` holds at least 32 random characters:
   ```bash
   firebase apphosting:secrets:set CRON_SECRET --project dynasty-showcase
   firebase apphosting:secrets:set MAIL_LINK_SECRET --project dynasty-showcase
   firebase apphosting:secrets:set BREVO_API_KEY --project dynasty-showcase
   firebase apphosting:secrets:set MAIL_FROM_EMAIL --project dynasty-showcase
   firebase apphosting:secrets:set MAIL_ALERTS_TO --project dynasty-showcase
   firebase apphosting:secrets:set SHOWCASE_GATE_SECRET --project dynasty-showcase
   ```
4. Create the backend from this repository on `main`. Divan approves the Firebase App Hosting GitHub app for the
   new project. Then grant each secret above to it:
   ```bash
   firebase apphosting:backends:create --backend dynasty-showcase --primary-region us-central1 \
     --app <showcase web app id> --root-dir / --project dynasty-showcase
   firebase apphosting:secrets:grantaccess <NAME> --backend dynasty-showcase --project dynasty-showcase
   ```
   Then in the Firebase console (App Hosting > `dynasty-showcase` > Settings > Environment), set
   **Environment name** to `showcase`, so `apphosting.showcase.yaml` is used, and start a rollout.
5. Add the custom domain `showcase.dynastyestates.co.za` to the backend. Add the DNS records App Hosting
   asks for at GoDaddy, and touch nothing else there. Add the domain to Firebase Auth's authorised domains.
6. Allow `https://showcase.dynastyestates.co.za/*` on the Google Maps key's referrers.
7. Deploy the rules and indexes to the showcase:
   ```bash
   npm run firebase:deploy:rules -- --project showcase
   npm run firebase:deploy:indexes -- --project showcase
   npm run firebase:deploy:storage -- --project showcase
   ```

8. Create your developer account **in the showcase project**. Live accounts don't exist there, and until a
   developer account exists, every page stays closed. Use a service-account key of `dynasty-showcase`
   (Project settings > Service accounts > Generate new private key; keep it out of the repository):
   ```bash
   node scripts/create-dev-account.mjs you@example.com "Your Name" --key ./dynasty-showcase-key.json
   ```
   The script makes the account in the key's own project and prints its password once. Sign in at
   `https://showcase.dynastyestates.co.za/auth/login`. The console then asks you to set up two-step sign-in,
   as it does on live. After that, turn Showcase Mode on at `/console/showcase` when the cast should be able
   to sign in. The cast itself comes in part 2.

**From then on: deploy every rules or index change to both projects** (`… -- --project showcase` after the live
deploy). The showcase rebuilds from `main` by itself, and its `/console/showcase` page shows whether it matches live.
