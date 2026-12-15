// End-to-end check of "Delete my account" (POST /api/account/delete) against the
// Auth and Firestore emulators, with real emulator ID tokens. Nothing touches the live project.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-dynasty-rules";
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: "service_account", project_id: "demo-dynasty-rules", client_email: "test@demo-dynasty-rules.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && AUTH_HOST, "run inside the emulators");

const { adminAuth, adminDb } = await import("../../src/lib/server/firebase-admin.ts");
const { deleteOwnAccount, DeletionError } = await import("../../src/lib/server/account-deletion.ts");
const { POST } = await import("../../src/app/api/account/delete/route.ts");
const auth = adminAuth();
const db = adminDb();

/** A real ID token from the Auth emulator (password sign-in), so auth_time is genuine. */
async function signIn(email, password) {
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  assert.ok(body.idToken, `signed in ${email}: ${JSON.stringify(body)}`);
  return body.idToken;
}
const call = (token, confirm) =>
  POST(new Request("http://localhost/api/account/delete", {
    method: "POST",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
    body: JSON.stringify({ confirm }),
  }));

const PW = "correct-horse-battery-1";
await auth.createUser({ uid: "self1", email: "self@example.test", password: PW, displayName: "Self Person" });
await auth.setCustomUserClaims("self1", { role: "seller" });
await auth.createUser({ uid: "dev2", email: "dev2@example.test", password: PW });
await auth.setCustomUserClaims("dev2", { role: "buyer", developer: true });
await auth.createUser({ uid: "boss1", email: "boss@example.test", password: PW });
await auth.setCustomUserClaims("boss1", { role: "agent" });

const seed = (p, d) => db.doc(p).set(d);
await seed("users/self1", { uid: "self1", email: "self@example.test", role: "seller" });
await seed("properties/sp1", { ownerId: "self1", status: "Published", title: "Their home" });
await seed("inquiries/si1", { userId: "self1", userEmail: "self@example.test", contactName: "Self", propertyId: "x", status: "new" });
await seed("saved_searches/sss1", { userId: "self1", query: "x" });
await seed("agencies/boss1", { principalUid: "boss1", name: "Boss Realty" });
await seed("agency_members/boss1_m1", { principalUid: "boss1", memberUid: "m1" });

// --- The route refuses without a session, and with a bad token.
assert.equal((await call(null, "x")).status, 401);
assert.equal((await call("not-a-token", "x")).status, 401);

// --- Staff accounts: refused, even a developer testing as a buyer.
let res = await call(await signIn("dev2@example.test", PW), "dev2@example.test");
assert.equal(res.status, 403);
assert.match((await res.json()).error, /staff account/);
await auth.getUser("dev2"); // still there

// --- An agency principal with members: refused, pointing at Agency > Team.
res = await call(await signIn("boss@example.test", PW), "boss@example.test");
assert.equal(res.status, 403);
assert.match((await res.json()).error, /1 member\. Remove them under Agency > Team/);
assert.equal((await db.doc("agencies/boss1").get()).exists, true, "the agency is untouched");

// --- Wrong confirmation: refused, nothing changes.
const fresh = await signIn("self@example.test", PW);
res = await call(fresh, "someone-else@example.test");
assert.equal(res.status, 400);
assert.match((await res.json()).error, /Type your e-mail address exactly/);
assert.equal((await db.doc("properties/sp1").get()).get("status"), "Published");

// --- An old sign-in: refused with code "reauth" (checked on the server function,
// since a real token's auth_time cannot be backdated).
await assert.rejects(
  deleteOwnAccount({ uid: "self1", auth_time: Math.floor(Date.now() / 1000) - 600 }, "self@example.test"),
  (e) => e instanceof DeletionError && e.status === 401 && e.code === "reauth" && /sign in again/.test(e.message),
);
await assert.rejects(
  deleteOwnAccount({ uid: "self1" }, "self@example.test"),
  (e) => e instanceof DeletionError && e.code === "reauth",
  "no auth_time counts as too old",
);
assert.equal((await db.doc("properties/sp1").get()).get("status"), "Published", "still nothing changed");

// --- The real thing, through the route with a fresh sign-in.
res = await call(fresh, " Self@Example.test ");
assert.equal(res.status, 200, await res.clone().text());
const body = await res.json();
assert.equal(body.ok, true);
assert.deepEqual(body.summary.listingsWithdrawn, 1);
console.log("summary", JSON.stringify(body.summary));

await assert.rejects(auth.getUser("self1"), "sign-in account deleted");
assert.equal((await db.doc("users/self1").get()).exists, false);
assert.equal((await db.doc("saved_searches/sss1").get()).exists, false);
assert.equal((await db.doc("properties/sp1").get()).get("status"), "Archived", "their listing is withdrawn");
const si1 = (await db.doc("inquiries/si1").get()).data();
assert.equal(si1.userEmail, undefined);
assert.equal(si1.personDeleted, true);

const tomb = (await db.doc("deleted_accounts/self1").get()).data();
assert.equal(tomb.status, "done");
assert.equal(tomb.by, "self");
const audit = (await db.collection("audit_logs").where("action", "==", "account.delete.self").get()).docs.map((d) => d.data());
assert.equal(audit.length, 1);
assert.equal(audit[0].actorId, "self1");
assert.equal(audit[0].actorEmail, null, "no e-mail address kept in the audit log");
assert.equal(JSON.stringify(audit[0]).includes("self@example.test"), false);
const events = await db.collection("console_events").where("action", "==", "account.delete.self").get();
assert.equal(events.size, 1, "developers see it in the console's event log");
assert.equal(JSON.stringify(events.docs[0].data()).includes("self@example.test"), false);

// --- The same token again: the account is gone, so the session is refused.
assert.equal((await call(fresh, "self@example.test")).status, 401);

console.log("delete my account end-to-end: all assertions passed");
process.exit(0);
