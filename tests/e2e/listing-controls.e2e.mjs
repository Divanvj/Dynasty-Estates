// End-to-end check of the lister's listing controls (lister console A2) against
// the Auth and Firestore emulators: PUT /api/listings/[id]/status with a move,
// and how moderators' pauses and rejections are recorded. Nothing touches the
// live project.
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
const { PUT } = await import("../../src/app/api/listings/[id]/status/route.ts");
const { POST: COPY } = await import("../../src/app/api/listings/[id]/copy/route.ts");
const { decideListing } = await import("../../src/lib/server/moderation-decision.ts");
const Console = await import("../../src/lib/server/console-listings.ts");
const auth = adminAuth();
const db = adminDb();

async function signIn(email, password) {
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  assert.ok(body.idToken, `signed in ${email}`);
  return body.idToken;
}
async function move(token, id, body) {
  const res = await PUT(
    new Request(`http://localhost/api/listings/${id}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: await res.json() };
}
async function copy(token, id) {
  const res = await COPY(
    new Request(`http://localhost/api/listings/${id}/copy`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: await res.json() };
}
const get = async (id) => (await db.doc(`properties/${id}`).get()).data();
const audits = async (id, action) =>
  (await db.collection("audit_logs").where("resource", "==", `properties/${id}`).get()).docs.map((d) => d.data()).filter((a) => !action || a.action === action);

const PW = "correct-horse-battery-1";
for (const uid of ["agent1", "seller1", "mod1"]) await auth.createUser({ uid, email: `${uid}@example.test`, password: PW });
await auth.setCustomUserClaims("agent1", { role: "agent" });
await auth.setCustomUserClaims("seller1", { role: "seller" });
await auth.setCustomUserClaims("mod1", { role: "moderator" });
await db.doc("practitioners/agent1").set({ status: "verified", fullName: "Agent One" });

const NOW = new Date().toISOString();
const seed = (id, d) => db.doc(`properties/${id}`).set({ title: `Home ${id}`, ...d });
// agent1 is on Discovery (no plan record): 3 live listings.
for (const id of ["A1", "A2", "A3"]) await seed(id, { ownerId: "agent1", status: "Published" });
await seed("A4", { ownerId: "agent1", status: "Paused", pausedBy: "owner", pausedAt: NOW, pausedFrom: "Published" });
await seed("A5", { ownerId: "agent1", status: "Paused", pausedBy: "moderator", pausedAt: NOW, moderationFeedback: "Wrong photos" });
await seed("A6", { ownerId: "agent1", status: "Paused", moderationFeedback: "Taken out before pausedBy existed" });
await seed("S1", { ownerId: "seller1", status: "Published" });
await seed("S2", { ownerId: "seller1", status: "Submitted", pausedBy: "owner", pausedAt: NOW, pausedFrom: "Published" });
await seed("S3", { ownerId: "seller1", status: "Paused", pausedBy: "owner", pausedAt: "2026-01-01T00:00:00.000Z", pausedFrom: "Published" });
await seed("S4", { ownerId: "seller1", status: "Sold" });

const agent = await signIn("agent1@example.test", PW);
const seller = await signIn("seller1@example.test", PW);

// --- Refusals before anything changes.
assert.equal((await move(null, "A1", { move: "pause" })).status, 401);
assert.equal((await move(seller, "A1", { move: "pause" })).status, 403, "someone else's listing");
assert.equal((await move(agent, "A1", { status: "Paused" })).status, 400, "the old body shape is refused");
assert.equal((await move(agent, "A1", { move: "delete" })).status, 400);
assert.equal((await move(agent, "nope", { move: "pause" })).status, 404);
assert.equal((await get("A1")).status, "Published");

// --- Pause: out of search, recording who, when and from what.
let r = await move(agent, "A1", { move: "pause" });
assert.equal(r.status, 200);
assert.deepEqual(r.body, { status: "Paused" });
let a1 = await get("A1");
assert.equal(a1.status, "Paused");
assert.equal(a1.pausedBy, "owner");
assert.equal(a1.pausedFrom, "Published");
assert.ok(Date.parse(a1.pausedAt) > Date.now() - 60_000, "pausedAt is now");
assert.equal((await audits("A1", "listing.pause")).length, 1);
assert.equal((await audits("A1", "listing.pause"))[0].actorId, "agent1");
// A second tap is not a failure, and files no second entry.
assert.equal((await move(agent, "A1", { move: "pause" })).status, 200);
assert.equal((await audits("A1", "listing.pause")).length, 1);

// --- Put back within 30 days: straight back, pause fields gone.
r = await move(agent, "A1", { move: "putBack" });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual(r.body, { status: "Published" });
a1 = await get("A1");
assert.equal(a1.status, "Published");
for (const f of ["pausedBy", "pausedAt", "pausedFrom"]) assert.equal(a1[f], undefined, `${f} cleared`);
assert.equal((await audits("A1", "listing.putBack")).length, 1);

// --- Over the plan: 3 live already, so a 4th can't come back, and stays paused.
r = await move(agent, "A4", { move: "putBack" });
assert.equal(r.status, 409);
assert.match(r.body.error, /^Your Discovery plan allows 3 live listings and 3 are live/);
assert.equal((await get("A4")).status, "Paused");
assert.equal((await get("A4")).pausedBy, "owner", "nothing changed");
assert.equal((await audits("A4")).length, 0);

// --- A moderator's pause, or one from before pausedBy existed, is not the lister's to lift.
r = await move(agent, "A5", { move: "putBack" });
assert.equal(r.status, 409);
assert.match(r.body.error, /moderators/);
assert.equal((await move(agent, "A6", { move: "putBack" })).status, 409);
assert.equal((await get("A5")).status, "Paused");

// --- Under offer and back, as before.
assert.deepEqual((await move(agent, "A2", { move: "underOffer" })).body, { status: "Under offer" });
assert.equal((await move(agent, "A2", { move: "underOffer" })).status, 200, "double tap");
assert.equal((await audits("A2", "listing.underOffer")).length, 1);
// Paused from under offer comes back under offer.
assert.equal((await move(agent, "A2", { move: "pause" })).status, 200);
assert.equal((await get("A2")).pausedFrom, "Under offer");
assert.deepEqual((await move(agent, "A2", { move: "putBack" })).body, { status: "Under offer" });
assert.deepEqual((await move(agent, "A2", { move: "backOnMarket" })).body, { status: "Published" });

// --- A private seller: no plan limit; an old pause goes back through review.
assert.equal((await move(seller, "S1", { move: "pause" })).status, 200);
assert.deepEqual((await move(seller, "S1", { move: "putBack" })).body, { status: "Published" });
r = await move(seller, "S3", { move: "putBack" });
assert.deepEqual(r.body, { status: "Submitted" });
assert.equal((await get("S3")).pausedBy, undefined);
assert.equal((await audits("S3", "listing.putBackForReview")).length, 1);

// --- Withdraw: anything not closed; a closed listing is refused.
r = await move(seller, "S1", { move: "withdraw" });
assert.deepEqual(r.body, { status: "Archived" });
const s1 = await get("S1");
assert.equal(s1.archivedReason, "withdrawn");
assert.ok(s1.withdrawnAt);
assert.equal((await move(seller, "S1", { move: "withdraw" })).status, 200, "double tap");
assert.equal((await audits("S1", "listing.withdraw")).length, 1);
assert.equal((await move(seller, "S4", { move: "withdraw" })).status, 409, "a sold listing stays sold");
assert.equal((await move(agent, "A5", { move: "withdraw" })).status, 200, "a moderator's pause can still be withdrawn");
assert.equal((await get("A5")).pausedBy, undefined);

// --- A review decision clears pause fields a listing still carries. A private
// listing with no package waits for payment (lister console A3).
await decideListing("S2", "Approved", "", { uid: "mod1", email: "mod1@example.test" });
const s2 = await get("S2");
assert.equal(s2.status, "Approved");
assert.equal(s2.waitingFor, "payment");
for (const f of ["pausedBy", "pausedAt", "pausedFrom"]) assert.equal(s2[f], undefined, `${f} cleared on approval`);
// A rejection is recorded as one.
await seed("S5", { ownerId: "seller1", status: "Submitted" });
await decideListing("S5", "Rejected", "Not a real home", { uid: "mod1", email: "mod1@example.test" });
assert.equal((await get("S5")).status, "Archived");
assert.equal((await get("S5")).archivedReason, "rejected");

// --- The console: a moderator's pause and archive are recorded as theirs.
const dev = { uid: "dev1", email: "dev@example.test", role: "developer", testingAs: null, secondFactor: false, twoStepMissing: false };
await Console.actOnListing("A3", "pause", "Photos show another home", dev);
const a3 = await get("A3");
assert.equal(a3.status, "Paused");
assert.equal(a3.pausedBy, "moderator");
assert.ok(a3.pausedAt);
assert.equal((await move(agent, "A3", { move: "putBack" })).status, 409, "the lister can't lift it");
await Console.actOnListing("A3", "archive", "", dev);
const a3b = await get("A3");
assert.equal(a3b.archivedReason, "rejected");
assert.equal(a3b.pausedBy, undefined, "pause fields cleared on archive");
await Console.actOnListing("A3", "restoreDraft", "", dev);
assert.equal((await get("A3")).archivedReason, undefined, "restored: no longer rejected");

// --- Copy as new listing.
for (const uid of ["agent2", "seller2"]) await auth.createUser({ uid, email: `${uid}@example.test`, password: PW });
await auth.setCustomUserClaims("agent2", { role: "agent" });
await db.doc("practitioners/agent2").set({ status: "pending" });
await auth.setCustomUserClaims("seller2", { role: "seller", developer: true });
const BUCKET = "demo-dynasty-rules.firebasestorage.app";
const theirPhoto = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/listing-photos%2Fother1%2F0b5c-77.jpg?alt=media&token=t`;
await seed("C1", {
  ownerId: "agent1", agentId: "agent1", status: "Published", slug: "garden-cottage", price: "R 1 150 000", listingType: "sale",
  description: "A cottage with a garden.", features: ["pool", "borehole"], propertyId: "phys1", ratesAndTaxes: "R 900",
  sale: { price: 1 }, mandateType: "sole", disclosureSignedOn: "2026-01-01", onShow: { isoDate: "2026-12-20", time: "10:00" },
  moderationFeedback: "Old note", moderatedBy: "mod1", publishedAt: "2026-11-01T00:00:00Z", pausedBy: "owner", views: 40,
  gallery: [theirPhoto, "https://example.com/elsewhere.jpg"], image: theirPhoto, photoChecks: [{ url: theirPhoto, width: 1 }],
});
const before = await get("C1");
r = await copy(agent, "C1");
assert.equal(r.status, 201, JSON.stringify(r.body));
const copyId = r.body.id;
assert.ok(copyId && copyId !== "C1");
const c = await get(copyId);
assert.equal(c.status, "Draft");
assert.equal(c.ownerId, "agent1");
assert.equal(c.agentId, "agent1");
assert.equal(c.copiedFrom, "C1", "moderators see where a copy came from");
assert.ok(c.propertyId && c.propertyId !== "phys1", "its own physical record");
const phys = (await db.doc(`physical_properties/${c.propertyId}`).get()).data();
assert.equal(phys.ownerId, "agent1");
assert.equal(c.title, "Home C1");
assert.equal(c.price, "R 1 150 000");
assert.deepEqual(c.features, ["pool", "borehole"]);
assert.notEqual(c.slug, "garden-cottage");
assert.match(c.slug, /^garden-cottage-[a-z0-9]{5}$/);
for (const f of ["sale", "mandateType", "disclosureSignedOn", "moderationFeedback", "moderatedBy", "publishedAt", "pausedBy", "pausedAt", "pausedFrom", "archivedReason", "withdrawnAt", "views"]) {
  assert.equal(c[f], undefined, `${f} is not copied`);
}
assert.equal(c.onShow, null, "a show day is a dated event: not copied");
assert.deepEqual(c.gallery, [], "someone else's photo and an outside address are left out");
assert.equal(c.image, "");
assert.deepEqual(c.photoChecks, []);
assert.ok(c.createdAt && c.createdAt.toMillis() > Date.now() - 60_000, "a fresh createdAt");
assert.equal(typeof c.qualityScore, "number");
assert.deepEqual(await get("C1"), before, "the original is unchanged");
assert.equal((await audits(copyId, "listing.copy")).length, 1);
// Who may copy: the owner of the listing, whoever they are (anyone may start a listing, A3).
assert.equal((await copy(null, "C1")).status, 401);
assert.equal((await copy(seller, "C1")).status, 403, "someone else's listing");
await seed("S6", { ownerId: "seller1", status: "Published" });
r = await copy(seller, "S6");
assert.equal(r.status, 201, "a private seller copies into a draft");
assert.equal((await get(r.body.id)).status, "Draft");
await seed("G1", { ownerId: "agent2", status: "Published" });
r = await copy(await signIn("agent2@example.test", PW), "G1");
assert.equal(r.status, 201, "an agent awaiting verification too");
await seed("D1", { ownerId: "seller2", status: "Archived", archivedReason: "withdrawn" });
const seller2 = await signIn("seller2@example.test", PW);
r = await copy(seller2, "D1");
assert.equal(r.status, 201, "a developer account may copy, a withdrawn listing included");
await seed("D2", { ownerId: "seller2", status: "Archived", archivedReason: "rejected" });
r = await copy(seller2, "D2");
assert.equal(r.status, 409, "a listing that wasn't approved stays as it is");
assert.match(r.body.error, /wasn't approved/);

console.log("listing controls end to end: all assertions passed");
process.exit(0);
