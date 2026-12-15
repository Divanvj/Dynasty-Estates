// End-to-end check of console part 4d (integrity fixes, resend a failed e-mail)
// against the Auth and Firestore emulators. The e-mail provider is a stub: no
// real e-mail leaves the machine and nothing touches the live project.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-dynasty-rules";
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: "service_account", project_id: "demo-dynasty-rules", client_email: "test@demo-dynasty-rules.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
process.env.BREVO_API_KEY = "stub-key";
process.env.MAIL_FROM_EMAIL = "info@example.test";
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && AUTH_HOST, "run inside the emulators");

// The provider stub: Brevo calls fail with a 503 until `brevoUp` is set.
const realFetch = globalThis.fetch;
let brevoUp = false;
const brevoCalls = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("api.brevo.com")) {
    brevoCalls.push(JSON.parse(init.body));
    return brevoUp
      ? new Response(JSON.stringify({ messageId: `m${brevoCalls.length}` }), { status: 201 })
      : new Response(JSON.stringify({ message: "Service unavailable" }), { status: 503 });
  }
  return realFetch(url, init);
};

const { adminAuth, adminDb } = await import("../../src/lib/server/firebase-admin.ts");
const { applyIntegrityFix } = await import("../../src/lib/server/integrity-fixes.ts");
const { sendMail, resendFailedMail, deleteExpiredMailRetries, MAIL_LOG, MAIL_RETRY } = await import("../../src/lib/server/mail.ts");
const { deleteOwnAccount } = await import("../../src/lib/server/account-deletion.ts");
const integrityRoute = await import("../../src/app/api/console/integrity/route.ts");
const emailRoute = await import("../../src/app/api/console/email/route.ts");
const auth = adminAuth();
const db = adminDb();

async function signIn(email, password) {
  const res = await realFetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  assert.ok(body.idToken, `signed in ${email}: ${JSON.stringify(body)}`);
  return body.idToken;
}
const post = (route, path, token, body) =>
  route.POST(new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));

const PW = "correct-horse-battery-1";
await auth.createUser({ uid: "dev1", email: "dev1@example.test", password: PW });
await auth.setCustomUserClaims("dev1", { role: "developer", developer: true });
await auth.createUser({ uid: "noprof", email: "noprof@example.test", displayName: "No Profile", phoneNumber: "+27820000001" });
await auth.setCustomUserClaims("noprof", { role: "agent" });
await auth.createUser({ uid: "mismatch", email: "mismatch@example.test" });
await auth.setCustomUserClaims("mismatch", { role: "seller" });
await auth.createUser({ uid: "fine", email: "fine@example.test" });
await auth.setCustomUserClaims("fine", { role: "buyer" });
await auth.createUser({ uid: "testing", email: "testing@example.test" });
await auth.setCustomUserClaims("testing", { role: "agent", developer: true });

const seed = (p, d) => db.doc(p).set(d);
await seed("users/mismatch", { uid: "mismatch", email: "mismatch@example.test", role: "buyer", displayName: "Kept" });
await seed("users/fine", { uid: "fine", role: "buyer" });
await seed("users/testing", { uid: "testing", role: "agent" });
await seed("properties/l1", { ownerId: "fine", status: "Published", title: "Still here" });
await seed("photo_fingerprints/fpGone", { listingId: "deletedListing", hash: "aa" });
await seed("photo_fingerprints/fpLive", { listingId: "l1", hash: "bb" });

// --- Orphaned fingerprints: only the one whose listing is gone goes.
let out = await applyIntegrityFix("fingerprint-orphans", ["fpGone", "fpLive", "fpNeverWas"]);
assert.deepEqual(out, { check: "fingerprint-orphans", fixed: 1, skipped: 2 });
assert.equal((await db.doc("photo_fingerprints/fpGone").get()).exists, false);
assert.equal((await db.doc("photo_fingerprints/fpLive").get()).exists, true, "a fingerprint with a live listing is kept");

// --- Missing profiles: created from the Auth account; an existing one is never overwritten.
out = await applyIntegrityFix("auth-no-profile", ["noprof", "ghostUid", "fine"]);
assert.deepEqual(out, { check: "auth-no-profile", fixed: 1, skipped: 2 });
const created = (await db.doc("users/noprof").get()).data();
assert.equal(created.role, "agent");
assert.equal(created.email, "noprof@example.test");
assert.equal(created.displayName, "No Profile");
assert.equal(created.phone, "+27820000001");
assert.ok(created.createdAt && created.updatedAt);
assert.equal((await db.doc("users/fine").get()).data().email, undefined, "existing profile untouched");
assert.equal((await db.doc("users/ghostUid").get()).exists, false, "no profile for an account that doesn't exist");

// --- Role mismatch: the profile follows the claim; a developer testing as an agent is a developer.
out = await applyIntegrityFix("role-mismatch", ["mismatch", "fine", "testing"]);
assert.deepEqual(out, { check: "role-mismatch", fixed: 2, skipped: 1 });
assert.equal((await db.doc("users/mismatch").get()).data().role, "seller");
assert.equal((await db.doc("users/mismatch").get()).data().displayName, "Kept", "only the role changes");
assert.equal((await db.doc("users/testing").get()).data().role, "developer");

// --- The route: only developers, only fixable checks, only sane id lists.
const devToken = await signIn("dev1@example.test", PW);
let res = await post(integrityRoute, "/api/console/integrity", devToken, { fix: "listing-owner", ids: ["x"] });
assert.equal(res.status, 400);
res = await post(integrityRoute, "/api/console/integrity", devToken, { fix: "role-mismatch", ids: [] });
assert.equal(res.status, 400);
res = await post(integrityRoute, "/api/console/integrity", devToken, { fix: "role-mismatch", ids: ["users/x"] });
assert.equal(res.status, 400);
res = await post(integrityRoute, "/api/console/integrity", devToken, { fix: "role-mismatch", ids: ["mismatch"] });
assert.equal(res.status, 200);
assert.deepEqual((await res.json()).outcome, { check: "role-mismatch", fixed: 0, skipped: 1 }, "already fixed: left alone");
const fixEvents = await db.collection("console_events").where("action", "==", "integrity.fix").get();
assert.equal(fixEvents.size, 1, "the fix is in the event log");
res = await post(integrityRoute, "/api/console/integrity", await signIn("fine@example.test", PW).catch(() => "nope"), { fix: "role-mismatch", ids: ["x"] });
assert.ok([401, 403].includes(res.status), "a non-developer is refused");

// --- A failed e-mail is kept whole; one with a one-time link is not.
let result = await sendMail({ kind: "enquiry", to: { email: "Buyer@Example.test", name: "Buyer" }, subject: "New enquiry", text: "Hello", html: "<p>Hello</p>", ref: "l1", replyTo: { email: "someone@example.test" } });
assert.equal(result.status, "failed");
let failedRows = await db.collection(MAIL_LOG).where("status", "==", "failed").get();
assert.equal(failedRows.size, 1);
const failedId = failedRows.docs[0].id;
assert.equal(failedRows.docs[0].get("resendable"), true);
assert.equal(failedRows.docs[0].get("to"), "Bu***@Example.test", "the log keeps the masked address only");
const kept = (await db.doc(`${MAIL_RETRY}/${failedId}`).get()).data();
assert.equal(kept.toEmail, "buyer@example.test");
assert.equal(kept.message.subject, "New enquiry");
assert.equal(kept.message.replyTo.email, "someone@example.test");
assert.ok(Date.parse(kept.expiresAt) - Date.parse(kept.failedAt) === 14 * 86_400_000);

result = await sendMail({ kind: "password_reset", to: { email: "x@example.test" }, subject: "Reset", text: "link", html: "link" });
assert.equal(result.status, "failed");
failedRows = await db.collection(MAIL_LOG).where("status", "==", "failed").get();
const resetRow = failedRows.docs.find((d) => d.get("kind") === "password_reset");
assert.equal(resetRow.get("resendable"), undefined);
assert.equal((await db.doc(`${MAIL_RETRY}/${resetRow.id}`).get()).exists, false, "a one-time link is never kept");

// --- Resend: once, through the provider again, and the log says so.
assert.equal((await post(emailRoute, "/api/console/email", devToken, { action: "resend", id: "../bad" })).status, 400);
assert.equal((await post(emailRoute, "/api/console/email", devToken, { action: "resend", id: resetRow.id })).status, 410);
brevoUp = true;
res = await post(emailRoute, "/api/console/email", devToken, { action: "resend", id: failedId });
assert.equal(res.status, 200);
assert.equal((await res.json()).result.status, "sent");
const sentPayload = brevoCalls.at(-1);
assert.deepEqual(sentPayload.to, [{ email: "Buyer@Example.test", name: "Buyer" }]);
assert.equal(sentPayload.subject, "New enquiry");
assert.deepEqual(sentPayload.replyTo, { email: "someone@example.test" });
const marked = (await db.doc(`${MAIL_LOG}/${failedId}`).get()).data();
assert.equal(marked.resentStatus, "sent");
assert.equal(marked.resendable, false);
assert.equal(marked.resentBy, "dev1@example.test");
assert.equal((await db.doc(`${MAIL_RETRY}/${failedId}`).get()).exists, false, "used once");
assert.equal((await resendFailedMail(failedId, "dev1")).status, "gone");
const resendEvents = await db.collection("console_events").where("action", "==", "email.resend").get();
assert.equal(resendEvents.size, 1);

// --- A resend that fails again keeps a fresh copy under its own row.
brevoUp = false;
await sendMail({ kind: "weekly_report", to: { email: "agent@example.test" }, subject: "Weekly", text: "t", html: "h" });
const weekly = (await db.collection(MAIL_LOG).where("kind", "==", "weekly_report").get()).docs[0];
const again = await resendFailedMail(weekly.id, "dev1");
assert.equal(again.result.status, "failed");
const weeklyRows = await db.collection(MAIL_LOG).where("kind", "==", "weekly_report").get();
assert.equal(weeklyRows.size, 2);
const fresh = weeklyRows.docs.find((d) => d.id !== weekly.id);
assert.equal(fresh.get("resendable"), true);
assert.equal((await db.doc(`${MAIL_RETRY}/${fresh.id}`).get()).exists, true);

// --- Nightly clean-up: copies past 14 days go.
await seed(`${MAIL_LOG}/oldRow`, { kind: "enquiry", status: "failed", resendable: true, at: "2026-11-01T00:00:00.000Z" });
await seed(`${MAIL_RETRY}/oldRow`, { message: { kind: "enquiry" }, toEmail: "old@example.test", failedAt: "2026-11-01T00:00:00.000Z", expiresAt: "2026-11-15T00:00:00.000Z" });
const cleaned = await deleteExpiredMailRetries();
assert.deepEqual(cleaned, { deleted: 1, more: false });
assert.equal((await db.doc(`${MAIL_RETRY}/oldRow`).get()).exists, false);
assert.equal((await db.doc(`${MAIL_LOG}/oldRow`).get()).data().resendable, false);
assert.equal((await db.doc(`${MAIL_RETRY}/${fresh.id}`).get()).exists, true, "recent copies stay");

// --- Deleting an account deletes failed e-mails addressed to it.
await auth.createUser({ uid: "leaver", email: "Leaver@example.test", password: PW });
await auth.setCustomUserClaims("leaver", { role: "buyer" });
await sendMail({ kind: "saved_search", to: { email: "leaver@example.test" }, subject: "Matches", text: "t", html: "h" });
assert.equal((await db.collection(MAIL_RETRY).where("toEmail", "==", "leaver@example.test").get()).size, 1);
const leaverToken = await auth.verifyIdToken(await signIn("leaver@example.test", PW));
await deleteOwnAccount(leaverToken, "leaver@example.test");
assert.equal((await db.collection(MAIL_RETRY).where("toEmail", "==", "leaver@example.test").get()).size, 0);

console.log("console part 4d end to end: all assertions passed");
process.exit(0);
