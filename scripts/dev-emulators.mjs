// npm run dev:emulators: the site on http://localhost:3200 against the Firebase
// emulators (Auth, Firestore, Storage) with seeded test data, never the live
// project (tracker 2.1, decision 4). See docs/LOCAL-DEV.md.
//
//   1. starts the emulators (project demo-dynasty-dev, the repo's rules),
//      keeping their data in .emulator-data/ between runs;
//   2. inside them, seeds accounts and listings (scripts/seed-emulators.mjs);
//   3. runs `next dev` with the demo project, a throwaway admin key and
//      NEXT_PUBLIC_USE_EMULATORS=1, so no e-mail is sent and no server call
//      can reach the live project, whatever .env.local holds.
//
// DEV_PORT=3300 npm run dev:emulators picks another port.
import { spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { existsSync } from "node:fs";

const PROJECT = "demo-dynasty-dev";
const DATA = ".emulator-data";
const PORT = process.env.DEV_PORT || "3200";

function run(command, args, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "inherit", shell: true, env });
    child.on("exit", (code) => resolve(code ?? 0));
  });
}

if (process.argv[2] !== "--inside") {
  const args = [
    "--yes",
    "firebase-tools@15.37.0",
    "emulators:exec",
    "--ui",
    "--only",
    "auth,firestore,storage",
    "--project",
    PROJECT,
    ...(existsSync(DATA) ? ["--import", DATA] : []),
    `--export-on-exit=${DATA}`,
    '"node scripts/dev-emulators.mjs --inside"',
  ];
  process.exit(await run("npx", args, process.env));
}

// ---- inside the emulators (emulators:exec set the *_EMULATOR_HOST variables)
for (const name of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"]) {
  if (!process.env[name]) {
    console.error(`${name} is not set: run this through npm run dev:emulators.`);
    process.exit(1);
  }
}

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const env = {
  ...process.env,
  NEXT_PUBLIC_USE_EMULATORS: "1",
  // Non-empty values here win over .env.local (Next only fills unset or empty ones).
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:demo",
  NEXT_PUBLIC_SITE_URL: `http://localhost:${PORT}`,
  // A key made now and thrown away: the emulators accept any signature, and
  // firebase-admin.ts refuses any non-demo key while NEXT_PUBLIC_USE_EMULATORS is on.
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
    type: "service_account",
    project_id: PROJECT,
    client_email: `local-dev@${PROJECT}.iam.gserviceaccount.com`,
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  }),
};

const seeded = await run("node", ["scripts/seed-emulators.mjs"], env);
if (seeded !== 0) process.exit(seeded);
console.log(`\nDynasty Estates on the emulators: http://localhost:${PORT}  (emulator UI: http://localhost:4000)\n`);
process.exit(await run("npx", ["next", "dev", "-p", PORT, "-H", "127.0.0.1"], env));
