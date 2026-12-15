// End-to-end check of console Listings against the Auth and Firestore emulators.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-dynasty-rules";
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ type: "service_account", project_id: "demo-dynasty-rules", client_email: "t@demo-dynasty-rules.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);

const { adminAuth, adminDb } = await import("../../src/lib/server/firebase-admin.ts");
const L = await import("../../src/lib/server/console-listings.ts");
const auth = adminAuth();
const db = adminDb();
const caller = { uid: "dev1", email: "dev@example.test", role: "developer", testingAs: null, secondFactor: false, twoStepMissing: false };

await auth.createUser({ uid: "agent1", email: "agent@example.test" });
await auth.setCustomUserClaims("agent1", { role: "agent" });
await db.doc("practitioners/agent1").set({ status: "verified", fullName: "Agent One" });
const seed = (id, d) => db.doc(`properties/${id}`).set({ ownerId: "agent1", title: `Home ${id}`, ...d });
for (const id of ["live1", "live2", "live3"]) await seed(id, { status: "Published" });
await seed("sub1", { status: "Submitted", propertyId: "phys1" });
await seed("arch1", { status: "Archived" });
await db.doc("physical_properties/phys1").set({ ownerId: "agent1" });
await db.doc("photo_fingerprints/fp1").set({ listingId: "sub1", ownerId: "agent1" });
await db.doc("listing_stats/sub1_20261201").set({ listingId: "sub1", ownerId: "agent1", date: "20261201", views: 5 });
await db.doc("inquiries/q1").set({ propertyId: "sub1", userId: "b1", status: "new" });

const list = await L.listListings();
assert.equal(list.total, 5);
assert.equal(list.rows[0].id, "sub1", "waiting listings first");
assert.equal(list.rows[0].ownerEmail, "agent@example.test");

// Discovery allows 3 live listings: a 4th approved waits for room (lister console A3).
assert.equal(await L.actOnListing("sub1", "approve", "", caller), "Approved: it goes live once their plan has room.");
assert.equal((await db.doc("properties/sub1").get()).get("status"), "Approved");
assert.equal((await db.doc("properties/sub1").get()).get("waitingFor"), "room");

// Notes are required where the owner must be told why.
await assert.rejects(L.actOnListing("live1", "pause", "", caller), /Write a note/);
assert.match(await L.actOnListing("live1", "pause", "Photos show another home", caller), /Taken out of search/);
const live1 = (await db.doc("properties/live1").get()).data();
assert.equal(live1.status, "Paused");
assert.equal(live1.moderationFeedback, "Photos show another home");

// Taking live1 out made room: the waiting listing went live by itself, with publishedAt.
const sub1 = (await db.doc("properties/sub1").get()).data();
assert.equal(sub1.status, "Published");
assert.ok(sub1.publishedAt, "publishedAt stamped");
assert.equal(sub1.waitingFor, undefined);

// Actions a status doesn't allow are refused.
await assert.rejects(L.actOnListing("arch1", "pause", "x", caller), /can't be changed that way/);
await assert.rejects(L.actOnListing("live2", "approve", "", caller), /no longer waiting for review/);
assert.match(await L.actOnListing("arch1", "restoreDraft", "", caller), /Draft/);
assert.match(await L.actOnListing("live2", "archive", "", caller), /Archived/);

// Example toggle.
await L.setExample("live3", true, caller);
assert.equal((await db.doc("properties/live3").get()).get("example"), true);

// Detail: stats and counts.
const detail = await L.listingDetail("sub1");
assert.equal(detail.stats.allTime.views, 5);
assert.equal(detail.enquiries, 1);
assert.deepEqual(detail.actions, ["pause", "archive"]);

// Delete: wrong title refused; then listing, fingerprints, stats and the unused home record go; the enquiry stays.
await assert.rejects(L.deleteListing("sub1", "Home sub", caller), /exactly to confirm/);
assert.match(await L.deleteListing("sub1", " home SUB1 ", caller), /Deleted/);
for (const p of ["properties/sub1", "photo_fingerprints/fp1", "listing_stats/sub1_20261201", "physical_properties/phys1"]) assert.equal((await db.doc(p).get()).exists, false, `${p} deleted`);
assert.equal((await db.doc("inquiries/q1").get()).exists, true, "the buyer's enquiry stays");

const events = await db.collection("console_events").get();
const actions = events.docs.map((d) => d.get("action")).sort();
assert.ok(actions.includes("listings.pause") && actions.includes("listings.review") && actions.includes("listings.delete") && actions.includes("listings.markExample"), actions.join(","));
const audits = await db.collection("audit_logs").get();
assert.ok(audits.size >= 5, `audit entries: ${audits.size}`);
console.log("console listings end-to-end: all assertions passed");
process.exit(0);
