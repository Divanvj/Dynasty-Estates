/**
 * The way back in if two-step sign-in locks people out (console design part 3,
 * tracker 1.4): for example every developer lost their phone.
 *
 * Usage:
 *   node scripts/two-step-off.mjs --key ./service-account.json
 *       Stops requiring two-step for the console and /admin (platform_config/security).
 *   node scripts/two-step-off.mjs --key ./service-account.json --remove someone@example.com
 *       Also removes that account's authenticator app and signs it out everywhere,
 *       so it can sign in with its password and set up a new app.
 *   # or with FIREBASE_SERVICE_ACCOUNT_PATH / GOOGLE_APPLICATION_CREDENTIALS exported
 *
 * Both are recorded in the console's event log. The servers notice the switch
 * within about 30 seconds (they cache it that long).
 */
import { readFileSync } from "node:fs";
import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : undefined;
};

const keyPath = arg("--key") ?? process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
const removeEmail = arg("--remove");
if (process.argv.includes("--remove") && !removeEmail) {
  console.error("usage: node scripts/two-step-off.mjs [--key <service-account.json>] [--remove <email>]");
  process.exit(1);
}

const credential = keyPath ? cert(JSON.parse(readFileSync(keyPath, "utf8"))) : applicationDefault();
initializeApp({ credential, projectId: "dynasty-estates" });
const auth = getAuth();
const db = getFirestore();

const event = (action, summary, details = {}) =>
  db.collection("console_events").add({ actorId: "script", actorEmail: null, actorRole: "system", action, summary, details, createdAt: new Date() });

await db.doc("platform_config/security").set({ requireTwoStep: false, updatedAt: new Date().toISOString(), updatedBy: "scripts/two-step-off.mjs" });
await event("security.twoStep", "Two-step sign-in is no longer required (turned off with scripts/two-step-off.mjs)", { requireTwoStep: false });
console.log("Two-step sign-in is no longer required. The site picks this up within about 30 seconds.");

if (removeEmail) {
  const user = await auth.getUserByEmail(removeEmail);
  await auth.updateUser(user.uid, { multiFactor: { enrolledFactors: null } });
  await auth.revokeRefreshTokens(user.uid);
  await event("users.removeTwoStep", `Removed the authenticator app from ${removeEmail} (scripts/two-step-off.mjs)`, { uid: user.uid });
  console.log(`Removed the authenticator app from ${removeEmail} and signed it out everywhere.`);
}
