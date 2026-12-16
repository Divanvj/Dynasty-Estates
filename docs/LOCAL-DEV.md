# Local development on the Firebase emulators

Tracker 2.1, decision 4 (7 Dec 2026): develop and test against the Firebase
emulators on your own machine, not the live `dynasty-estates` project.

```
npm run dev:emulators
```

Then open http://localhost:3200. The emulator UI (browse data, accounts and
files) is on http://localhost:4000.

Stop `npm run dev` first if it is running: two `next dev` runs can't share the `.next` folder.

## What it does

1. Starts the Auth, Firestore and Storage emulators for the demo project
   `demo-dynasty-dev`, with the repository's `firestore.rules` and
   `storage.rules`. Data is kept in `.emulator-data/` (git-ignored) when you
   stop with Ctrl+C, and loaded again next time. Delete the folder to start
   clean.
2. Seeds test accounts, listings, saved searches, saved homes, enquiries and
   three weeks of listing statistics (`scripts/seed-emulators.mjs`; running it
   again writes the same records over).
3. Runs `next dev` with the demo project, a throwaway admin key made for this
   run, and `NEXT_PUBLIC_USE_EMULATORS=1`.

## Nothing reaches the live project

- The browser connects to the emulators (`src/lib/firebase.ts`).
- The server's Admin SDK refuses any key that is not for a `demo-` project
  while `NEXT_PUBLIC_USE_EMULATORS=1` (`src/lib/server/firebase-admin.ts`),
  so a live key in `.env.local` is never used.
- No e-mail is sent (`src/lib/server/mail.ts`): each one is logged in the
  emulator's `mail_log` as skipped, "Running on the local emulators".
- Calls to Google services that have no emulator (App Hosting, Cloud
  Logging) fail and the console shows them as not connected.

## Test accounts

All sign in at `/auth/login` with the password `dynasty-local-only`. These
accounts exist only in the Auth emulator on your machine.

| E-mail | Role | Has |
| --- | --- | --- |
| `dev@dynasty.test` | developer | the console; switch role with the pill |
| `agent@dynasty.test` | agent (verified) | five listings, enquiries at different stages, daily stats |
| `seller@dynasty.test` | private seller | a live listing, one waiting for review, one needing changes |
| `buyer@dynasty.test` | buyer | saved searches (alerts on) and saved homes |
| `buyer2@dynasty.test` | buyer | saved searches, one with alerts off |

## Server code without the browser

Route handlers and server functions are tested end to end on the emulators
from plain Node, with real emulator ID tokens: `npm run test:e2e` runs every
`tests/e2e/*.e2e.mjs` on an empty emulator (`E2E_ONLY=<name>` runs one).
`tests/e2e/loader.mjs` maps the `@/`, `server-only` and `next/server` imports.
CI runs them on every pull request (tracker 2.13).

`npm test` runs every unit test file (`tests/*.test.mjs`) in plain Node, with
no emulators. `npm run test:all` runs those, the Firestore and Storage rules
tests and the end-to-end tests: everything CI runs except lint, the type check
and the build. The emulator suites use the default ports, so stop
`npm run dev:emulators` first, or use the alternate ports in
`.firebase-e2e-ports.json`.
