// End-to-end check of the Showcase switch in the developer console (spec
// docs/superpowers/specs/2026-12-17-showcase-design.md, 7.3) against the Auth
// and Firestore emulators: developers only, the change is stored and logged,
// and live has no such route. Nothing touches the live project.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-dynasty-rules";
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: "service_account", project_id: "demo-dynasty-rules", client_email: "test@demo-dynasty-rules.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
process.env.NEXT_PUBLIC_SITE_MODE = "showcase";
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, "run inside the emulators");

const { adminAuth, adminDb } = await import("../../src/lib/server/firebase-admin.ts");
const { GET, PUT } = await import("../../src/app/api/console/showcase/route.ts");
const { readShowcaseSwitch } = await import("../../src/lib/server/showcase.ts");
const auth = adminAuth();
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PW = "correct-horse-battery-1";

async function account(email, claims) {
  const user = await auth.createUser({ email, password: PW, emailVerified: true });
  if (claims) await auth.setCustomUserClaims(user.uid, claims);
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PW, returnSecureToken: true }),
  });
  return (await res.json()).idToken;
}
const call = (method, token, body) =>
  method(new Request("http://localhost/api/console/showcase", {
    method: method === GET ? "GET" : "PUT",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));

const dev = await account("dev@showcase.test", { developer: true, role: "developer" });
const persona = await account("ayesha@showcase.test", { showcase: true, role: "agent" });

// Developers only.
assert.equal((await call(GET, null)).status, 401);
assert.equal((await call(GET, persona)).status, 403, "the cast can't reach the console");
assert.equal((await call(PUT, persona, { on: true })).status, 403);

// Read: off by default, with both builds (live's may be unreachable here: null).
let res = await call(GET, dev);
assert.equal(res.status, 200);
let body = await res.json();
assert.equal(body.on, false);
assert.ok("here" in body.build && "live" in body.build);

// A bad body changes nothing.
assert.equal((await call(PUT, dev, { on: "yes" })).status, 400);
assert.equal((await readShowcaseSwitch()).on, false);

// On, stored and logged.
res = await call(PUT, dev, { on: true });
assert.equal(res.status, 200);
body = await res.json();
assert.equal(body.on, true);
assert.equal(body.updatedBy, "dev@showcase.test");
assert.equal((await readShowcaseSwitch()).on, true);
const events = await adminDb().collection("console_events").where("action", "==", "showcase.switch").get();
assert.equal(events.size, 1);
assert.equal(events.docs[0].data().summary, "Showcase Mode on");

res = await call(PUT, dev, { on: false });
assert.equal((await res.json()).on, false);
const off = await adminDb().collection("console_events").where("summary", "==", "Showcase Mode off").get();
assert.equal(off.size, 1);

// Live has no such route, signed in or not.
process.env.NEXT_PUBLIC_SITE_MODE = "";
assert.equal((await call(GET, dev)).status, 404);
assert.equal((await call(PUT, dev, { on: true })).status, 404);
assert.equal((await call(GET, null)).status, 404);

console.log("showcase console: all assertions passed");
