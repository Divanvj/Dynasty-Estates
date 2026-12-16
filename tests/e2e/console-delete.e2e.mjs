// End-to-end check of deleteAccount against the Auth and Firestore emulators. Nothing touches the live project.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-dynasty-rules";
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: "service_account", project_id: "demo-dynasty-rules", client_email: "test@demo-dynasty-rules.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, "run inside the emulators");

const { adminAuth, adminDb } = await import("../../src/lib/server/firebase-admin.ts");
const { deleteAccount, DeletionError } = await import("../../src/lib/server/account-deletion.ts");
const auth = adminAuth();
const db = adminDb();

const target = await auth.createUser({ uid: "target1", email: "target@example.test", displayName: "Target Person" });
await auth.setCustomUserClaims("target1", { role: "seller" });
await auth.createUser({ uid: "staff1", email: "staff@example.test" });
await auth.setCustomUserClaims("staff1", { role: "admin" });
const caller = { uid: "dev1", email: "dev@example.test", role: "developer", testingAs: null, secondFactor: false, twoStepMissing: false };

const seed = async (p, d) => db.doc(p).set(d);
await seed("users/target1", { uid: "target1", email: "target@example.test", displayName: "Target Person", role: "seller" });
await seed("users/target1/savedProperties/x1", { propertyId: "p9" });
await seed("properties/p1", { ownerId: "target1", status: "Published", title: "Live home" });
await seed("properties/p2", { ownerId: "target1", status: "Sold", title: "Sold home" });
await seed("properties/p3", { ownerId: "target1", status: "Draft", title: "Draft home" });
await seed("properties/other", { ownerId: "someoneElse", status: "Published", title: "Not theirs" });
await seed("inquiries/i1", { userId: "target1", userEmail: "target@example.test", contactName: "Target", contactPhone: "082", notes: "Hi", propertyId: "p9", status: "contacted" });
await seed("inquiries/i2", { userId: "buyer2", userEmail: "b2@example.test", contactName: "B2", propertyId: "p1", ownerId: "target1", status: "new" });
await seed("applications/a1", { applicantId: "target1", fullName: "Target Person", idNumber: "8001015009087", email: "t@e.test", phone: "082", employer: "X", netIncome: "1", propertyId: "p9", status: "submitted" });
await seed("support_requests/s1", { userId: "target1", userEmail: "target@example.test", message: "Help me", status: "new" });
await seed("saved_searches/ss1", { userId: "target1", query: "x" });
await seed("collections/c1", { ownerId: "target1", name: "Faves" });
await seed("collections/c1/items/i", { a: 1 });
await seed("email_prefs/target1", { weeklyReport: true });
await seed("notify_quota/target1", { n: 1 });
await seed("agent_contact/target1", { phone: "+27821234567", showPhone: true });
await seed("agency_members/p5_target1", { principalUid: "p5", memberUid: "target1" });
await seed("agency_invites/inv1", { principalUid: "p5", email: "target@example.test" });

// Refusals first: nothing may change.
await assert.rejects(deleteAccount("target1", "wrong@example.test", caller), (e) => e instanceof DeletionError && /exactly to confirm/.test(e.message));
await assert.rejects(deleteAccount("staff1", "staff@example.test", caller), (e) => e instanceof DeletionError && /staff account/.test(e.message));
await assert.rejects(deleteAccount("dev1", "dev@example.test", { ...caller }), (e) => e instanceof DeletionError);
assert.equal((await db.doc("properties/p1").get()).get("status"), "Published", "a refused delete changes nothing");

const summary = await deleteAccount("target1", " Target@Example.test ", caller);
console.log("summary", JSON.stringify(summary));

const gone = async (p) => assert.equal((await db.doc(p).get()).exists, false, `${p} deleted`);
await assert.rejects(auth.getUser("target1"), "sign-in account deleted");
for (const p of ["users/target1", "users/target1/savedProperties/x1", "saved_searches/ss1", "collections/c1", "collections/c1/items/i", "email_prefs/target1", "notify_quota/target1", "agent_contact/target1", "agency_members/p5_target1", "agency_invites/inv1"]) await gone(p);

assert.equal((await db.doc("properties/p1").get()).get("status"), "Archived", "live listing withdrawn");
assert.equal((await db.doc("properties/p3").get()).get("status"), "Archived", "draft withdrawn");
assert.equal((await db.doc("properties/p2").get()).get("status"), "Sold", "a sale record stays");
assert.equal((await db.doc("properties/other").get()).get("status"), "Published", "someone else's listing untouched");

const i1 = (await db.doc("inquiries/i1").get()).data();
assert.deepEqual([i1.userEmail, i1.contactName, i1.contactPhone, i1.notes], [undefined, undefined, undefined, undefined]);
assert.equal(i1.personDeleted, true);
assert.equal(i1.status, "contacted", "the enquiry's stage is kept");
assert.equal((await db.doc("inquiries/i2").get()).get("userEmail"), "b2@example.test", "a buyer's enquiry to their listing keeps the buyer's details");
const a1 = (await db.doc("applications/a1").get()).data();
assert.equal(a1.idNumber, undefined);
assert.equal(a1.fullName, undefined);
assert.equal(a1.status, "submitted");
assert.equal((await db.doc("support_requests/s1").get()).get("message"), undefined);

const tomb = (await db.doc("deleted_accounts/target1").get()).data();
assert.equal(tomb.status, "done");
assert.equal(JSON.stringify(tomb).includes("target@example.test"), false, "the tombstone holds no e-mail address");
const events = await db.collection("console_events").where("action", "==", "users.delete").get();
assert.equal(events.size, 1);
assert.equal(summary.listingsWithdrawn, 2);
assert.equal(summary.recordsAnonymised, 3);
console.log("account deletion end-to-end: all assertions passed");
process.exit(0);
