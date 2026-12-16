// Runs the server-side end-to-end tests in tests/e2e/*.e2e.mjs against the
// Auth, Firestore and Storage emulators (Storage for proof of payment, in
// payments.e2e.mjs): `npm run test:e2e`. A second Storage emulator shares the
// dev emulators' temp folder: with `npm run dev:emulators` running, recreate
// %TEMP%\firebase\storage\blobs afterwards. Each test gets an empty
// emulator (data cleared before it starts), real emulator ID tokens and a
// throwaway admin key, so nothing touches the live project. CI runs it on
// every pull request (tracker 2.13); run it before merging server changes.
//
// One file (bash): E2E_ONLY=console-part4d npm run test:e2e
// One file (PowerShell): $env:E2E_ONLY="console-part4d"; npm run test:e2e
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const PROJECT = "demo-dynasty-rules";
const firestore = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!firestore || !authHost) {
  console.error("Run this through npm run test:e2e (it starts the emulators).");
  process.exit(1);
}

const only = process.env.E2E_ONLY;
const files = readdirSync("tests/e2e")
  .filter((f) => f.endsWith(".e2e.mjs") && (!only || f.includes(only)))
  .sort();
if (!files.length) {
  console.error(`No e2e test matches "${only}".`);
  process.exit(1);
}

async function clearEmulators() {
  await fetch(`http://${firestore}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`http://${authHost}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
}

let failed = 0;
for (const file of files) {
  await clearEmulators();
  console.log(`\n▶ ${file}`);
  const run = spawnSync(
    process.execPath,
    ["--no-warnings", "--experimental-transform-types", "--import", "./tests/e2e/register.mjs", `./tests/e2e/${file}`],
    { stdio: "inherit" },
  );
  if (run.status !== 0) {
    failed += 1;
    console.error(`✖ ${file} failed (exit ${run.status})`);
  }
}

console.log(`\n${files.length - failed} of ${files.length} end-to-end tests passed.`);
process.exit(failed ? 1 : 0);
