// End-to-end check of the showcase's entry pass (spec
// docs/superpowers/specs/2026-12-17-showcase-design.md, 7.2–7.4) against the
// Auth and Firestore emulators: who /api/showcase/gate gives a pass to, the
// Showcase switch it reads (platform_config/showcase), and that live has no
// such route. Nothing touches the live project.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-dynasty-rules";
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: "service_account", project_id: "demo-dynasty-rules", client_email: "test@demo-dynasty-rules.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
process.env.NEXT_PUBLIC_SITE_MODE = "showcase";
process.env.SHOWCASE_GATE_SECRET = "g".repeat(48);
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, "run inside the emulators");

const { adminAuth } = await import("../../src/lib/server/firebase-admin.ts");
const { gateFor, readShowcaseSwitch, writeShowcaseSwitch } = await import("../../src/lib/server/showcase.ts");
const { POST, DELETE } = await import("../../src/app/api/showcase/gate/route.ts");
const { GATE_COOKIE, verifyGate } = await import("../../src/lib/showcase-gate.ts");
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
  const body = await res.json();
  assert.ok(body.idToken, `signed in ${email}`);
  return { uid: user.uid, token: body.idToken };
}
const gate = (token, method = POST) =>
  method(new Request("http://localhost:3300/api/showcase/gate", {
    method: method === POST ? "POST" : "DELETE",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }));
const cookieOf = (res) => {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${GATE_COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
};

// The switch: off until a developer turns it on.
assert.equal((await readShowcaseSwitch()).on, false, "no document means off");
await writeShowcaseSwitch(true, "dev@dynasty.test");
const on = await readShowcaseSwitch();
assert.equal(on.on, true);
assert.equal(on.updatedBy, "dev@dynasty.test");
assert.ok(on.updatedAt);
await writeShowcaseSwitch(false, "dev@dynasty.test");

// Who gets a pass (pure rule).
assert.equal(gateFor({ uid: "d", developer: true }, false), "developer");
assert.equal(gateFor({ uid: "d", role: "developer" }, false), "developer");
assert.equal(gateFor({ uid: "p", showcase: true }, false), null, "the cast waits for the switch");
assert.equal(gateFor({ uid: "p", showcase: true }, true), "persona");
assert.equal(gateFor({ uid: "p", showcase: "yes" }, true), null, "only the boolean claim");
assert.equal(gateFor({ uid: "b", role: "buyer" }, true), null);

// Through the route, with real emulator tokens.
const dev = await account("dev@showcase.test", { developer: true, role: "developer" });
const persona = await account("ayesha@showcase.test", { showcase: true, role: "agent" });
const buyer = await account("buyer@showcase.test");

assert.equal((await gate(null)).status, 401, "no token");
assert.equal((await gate("not-a-token")).status, 401, "bad token");

let res = await gate(dev.token);
assert.equal(res.status, 200, "a developer always gets in");
const devBody = await res.json();
assert.equal(devBody.ok, true);
assert.equal(devBody.kind, "developer");
// The browser learns when the pass runs out, to renew it on a long demo day.
assert.ok(Math.abs(devBody.expiresAt - (Date.now() + 8 * 60 * 60 * 1000)) < 60_000, "expires in 8 hours");
const devPass = cookieOf(res);
assert.deepEqual(verifyGate(devPass, Date.now(), process.env.SHOWCASE_GATE_SECRET), { uid: dev.uid, kind: "developer" });
assert.match(res.headers.get("set-cookie"), /HttpOnly/i);
assert.match(res.headers.get("set-cookie"), /SameSite=Lax/i);
assert.doesNotMatch(res.headers.get("set-cookie"), /Secure/i, "plain http locally");

res = await gate(persona.token);
assert.equal(res.status, 403, "the cast is refused while the switch is off");
assert.equal(cookieOf(res), null);

await writeShowcaseSwitch(true, "dev@showcase.test");
res = await gate(persona.token);
assert.equal(res.status, 200, "the cast gets in while it is on");
assert.equal((await res.json()).kind, "persona");
assert.ok(verifyGate(cookieOf(res), Date.now(), process.env.SHOWCASE_GATE_SECRET));

res = await gate(buyer.token);
assert.equal(res.status, 403, "an ordinary account never does");

// Signing out clears the pass.
res = await gate(null, DELETE);
assert.equal(res.status, 200);
assert.match(res.headers.get("set-cookie"), new RegExp(`${GATE_COOKIE}=;`));

// Over https the pass is Secure.
res = await POST(new Request("https://showcase.dynastyestates.co.za/api/showcase/gate", {
  method: "POST", headers: { Authorization: `Bearer ${dev.token}` },
}));
assert.match(res.headers.get("set-cookie"), /Secure/i);

// Without a usable secret no pass is handed out: it could never be accepted,
// and the answer says what is missing.
const realSecret = process.env.SHOWCASE_GATE_SECRET;
process.env.SHOWCASE_GATE_SECRET = "short";
res = await gate(dev.token);
assert.equal(res.status, 503);
assert.match((await res.json()).error, /SHOWCASE_GATE_SECRET/);
assert.equal(cookieOf(res), null);
process.env.SHOWCASE_GATE_SECRET = realSecret;

// Live has no such route.
process.env.NEXT_PUBLIC_SITE_MODE = "";
assert.equal((await gate(dev.token)).status, 404);
assert.equal((await gate(null, DELETE)).status, 404);

console.log("showcase gate: all assertions passed");
