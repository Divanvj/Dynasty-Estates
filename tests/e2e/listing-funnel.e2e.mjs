// End-to-end check of funnel tracking (tracker 2.19) against the Firestore
// emulator: /api/track counts listings shown in a list (impressions, sent in
// batches) and opened from one (clicks) on the owner's daily statistics, once
// per address per listing per 30 minutes, public listings only, bots skipped.
// Nothing touches the live project.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-dynasty-rules";
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: "service_account", project_id: "demo-dynasty-rules", client_email: "test@demo-dynasty-rules.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "run inside the emulators");

const { adminDb } = await import("../../src/lib/server/firebase-admin.ts");
const { POST } = await import("../../src/app/api/track/route.ts");
const { sastDay, statsDocId, MAX_IMPRESSION_BATCH } = await import("../../src/lib/listing-stats.ts");
const db = adminDb();

const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36";
async function track(body, { from = "10.0.0.1", ua = BROWSER } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const res = await POST(new Request("http://localhost/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": ua, "X-Forwarded-For": from },
    body: text,
  }));
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}
const today = sastDay();
async function stats(listingId) {
  return (await db.doc(`listing_stats/${statsDocId(listingId, today)}`).get()).data() ?? null;
}

await db.doc("properties/P1").set({ title: "One", ownerId: "owner1", status: "Published" });
await db.doc("properties/P2").set({ title: "Two", ownerId: "owner2", status: "Under offer" });
await db.doc("properties/D1").set({ title: "Draft", ownerId: "owner1", status: "Draft" });

// --- A batch of impressions: public listings counted on their owner's stats.
let r = await track({ event: "impression", listingIds: ["P1", "P2", "D1", "nope"] });
assert.equal(r.status, 200);
assert.equal(r.body.counted, 2, "the draft and the missing listing aren't counted");
assert.equal((await stats("P1")).impressions, 1);
assert.equal((await stats("P1")).ownerId, "owner1", "the owner comes from the listing, not the request");
assert.equal((await stats("P2")).impressions, 1);
assert.equal(await stats("D1"), null, "a draft has no list to be shown in");

r = await track({ event: "impression", listingIds: ["P1", "P2"] });
assert.equal(r.body.counted, 0, "the same address again within 30 minutes");
assert.equal((await stats("P1")).impressions, 1);

r = await track({ event: "impression", listingIds: ["P1"] }, { from: "10.0.0.2" });
assert.equal(r.body.counted, 1, "another visitor");
assert.equal((await stats("P1")).impressions, 2);

// --- A click from a list.
r = await track({ listingId: "P1", event: "click" });
assert.deepEqual(r.body, { counted: true });
assert.equal((await stats("P1")).clicks, 1);
r = await track({ listingId: "P1", event: "click" });
assert.equal(r.body.counted, false, "a repeat click within 30 minutes");
assert.equal((await stats("P1")).clicks, 1);

// --- Views still work as before, in the same daily document.
r = await track({ listingId: "P1", event: "view" });
assert.deepEqual(r.body, { counted: true });
const p1 = await stats("P1");
assert.deepEqual([p1.impressions, p1.clicks, p1.views], [2, 1, 1]);

// --- Refused or ignored.
r = await track({ event: "impression", listingIds: ["P1"] }, { from: "10.0.0.3", ua: "Googlebot/2.1" });
assert.equal(r.status, 204, "known bots are skipped");
assert.equal((await stats("P1")).impressions, 2);

const tooMany = Array.from({ length: MAX_IMPRESSION_BATCH + 1 }, (_, i) => `id${i}`);
assert.equal((await track({ event: "impression", listingIds: tooMany }, { from: "10.0.0.4" })).status, 400);
assert.equal((await track({ event: "view", listingIds: ["P1"] }, { from: "10.0.0.4" })).status, 400, "only impressions come in batches");
assert.equal((await track("x".repeat(5000), { from: "10.0.0.4" })).status, 413);

console.log("listing funnel end to end: all assertions passed");
process.exit(0);
