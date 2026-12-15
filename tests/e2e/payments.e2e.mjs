// End-to-end check of payment cover (lister console A3) against the Auth and
// Firestore emulators: which listings a plan or package covers, choosing a
// package, and putting covered listings live. Nothing touches the live project.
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
const P = await import("../../src/lib/server/payments.ts");
const { planScopeFor, setAgentPlan } = await import("../../src/lib/server/agent-plans.ts");
const { decideListing } = await import("../../src/lib/server/moderation-decision.ts");
const { recordSale } = await import("../../src/lib/server/sales.ts");
const Console = await import("../../src/lib/server/console-listings.ts");
const { setBillStatus, asCoverRecord } = await import("../../src/lib/payments.ts");
const { PUT } = await import("../../src/app/api/listings/[id]/status/route.ts");
const { GET: PLAN } = await import("../../src/app/api/account/plan/route.ts");
const auth = adminAuth();
const db = adminDb();
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;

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
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: await res.json() };
}
const DAY = 86_400_000;
const BY = { uid: "admin1", email: "admin1@example.test" };

const get = async (id) => (await db.doc(`properties/${id}`).get()).data();
const pkg = async (id) => (await db.doc(`packages/${id}`).get()).data();
const audits = async (id, action) =>
  (await db.collection("audit_logs").where("resource", "==", `properties/${id}`).get()).docs.map((d) => d.data()).filter((a) => a.action === action);
const rejects = async (fn, pattern) => {
  await assert.rejects(fn, (e) => { assert.match(e.message, pattern); return true; });
};

const PW = "correct-horse-battery-1";
for (const uid of ["dev1", "private1", "agent1", "agent2", "agent3", "admin1"]) await auth.createUser({ uid, email: `${uid}@example.test`, password: PW });
await auth.setCustomUserClaims("dev1", { role: "developer", developer: true });
await auth.setCustomUserClaims("agent1", { role: "agent" });
await auth.setCustomUserClaims("agent2", { role: "agent" });
await auth.setCustomUserClaims("agent3", { role: "agent" });
await auth.setCustomUserClaims("admin1", { role: "admin" });
await db.doc("practitioners/agent3").set({ status: "verified", fullName: "Agent Three" });
await db.doc("practitioners/agent1").set({ status: "verified", fullName: "Agent One" });
await db.doc("practitioners/agent2").set({ status: "pending", fullName: "Agent Two" });

const seed = (id, d) => db.doc(`properties/${id}`).set({ title: `Home ${id}`, listingType: "sale", ...d });
const ago = (days) => new Date(Date.now() - days * DAY);
await seed("D1", { ownerId: "dev1", status: "Approved" });
await seed("P1", { ownerId: "private1", status: "Approved", moderatedAt: ago(2) });
await seed("P2", { ownerId: "private1", status: "Draft", listingType: "rent" });
for (const id of ["G1", "G2", "G3"]) await seed(id, { ownerId: "agent1", status: "Published", publishedAt: ago(30) });
await seed("G4", { ownerId: "agent1", status: "Approved", moderatedAt: ago(3) });
await seed("G5", { ownerId: "agent1", status: "Approved", moderatedAt: ago(1) });
await seed("G6", { ownerId: "agent1", status: "Paused", pausedBy: "moderator", pausedAt: ago(1).toISOString() });
await seed("U1", { ownerId: "agent2", status: "Approved" });

// --- Which listings are covered.
assert.deepEqual((({ covered, waitingFor }) => ({ covered, waitingFor }))(await P.listingCover({ id: "D1", ownerId: "dev1" })), { covered: true, waitingFor: null }, "a developer is never billed");
assert.equal((await P.listingCover({ id: "P1", ownerId: "private1" })).waitingFor, "payment", "a private listing needs a package");
assert.equal((await P.listingCover({ id: "G4", ownerId: "agent1" })).waitingFor, "room", "Discovery's 3 are live");
assert.equal((await P.listingCover({ id: "U1", ownerId: "agent2" })).waitingFor, "payment", "an agent awaiting verification lists privately");

// --- Choosing a package.
await rejects(() => P.choosePackage("P2", "sell-90", BY), /rental package/);
await rejects(() => P.choosePackage("P2", "gold", BY), /Choose one of the packages/);
await P.choosePackage("P2", "rent-30", BY);
let p2 = await pkg("P2");
assert.equal(p2.status, "not_paid");
assert.equal(p2.ownerId, "private1");
assert.deepEqual(p2.item, { kind: "package", packageId: "rent-30", days: 30, amountZAR: 249 });
await db.doc("packages/P2").update({ status: "invoice_sent" });
await P.choosePackage("P2", "rent-90", BY);
p2 = await pkg("P2");
assert.equal(p2.item.packageId, "rent-90");
assert.equal(p2.status, "not_paid", "the invoice was for the old package");
assert.match(p2.history.at(-1).note, /Rent 90/);
await db.doc("packages/P2").update({ status: "paid" });
await rejects(() => P.choosePackage("P2", "rent-14", BY), /already paid/);

// --- Covered listings go live by themselves.
await P.choosePackage("P1", "sell-90", BY);
assert.equal(await P.publishCovered("private1", BY), 0, "not paid yet");
assert.equal((await get("P1")).waitingFor, "payment");
await db.doc("packages/P1").update({ status: "paid" });
assert.equal(await P.publishCovered("private1", BY), 1);
const p1 = await get("P1");
assert.equal(p1.status, "Published");
assert.ok(p1.publishedAt, "first published now");
assert.equal(p1.waitingFor, undefined);
const p1pkg = await pkg("P1");
assert.ok(p1pkg.startsAt, "the package's days start on its first day live");
assert.equal(Date.parse(p1pkg.endsAt) - Date.parse(p1pkg.startsAt), 90 * DAY);
assert.equal((await audits("P1", "listing.publishCovered")).length, 1);

// A payment pause lifts itself; an owner's or a moderator's never does.
const p3Start = ago(10).toISOString();
await seed("P3", { ownerId: "private1", status: "Paused", pausedBy: "payment", pausedFrom: "Under offer", pausedAt: ago(2).toISOString() });
await db.doc("packages/P3").set({ ownerId: "private1", listingId: "P3", status: "paid", item: { kind: "package", packageId: "sell-90", days: 90, amountZAR: 799 }, startsAt: p3Start, endsAt: new Date(Date.now() + 80 * DAY).toISOString(), graceDays: 7, clearingUntil: null, history: [] });
await seed("P4", { ownerId: "private1", status: "Paused", pausedBy: "owner", pausedFrom: "Published", pausedAt: ago(2).toISOString() });
await db.doc("packages/P4").set({ ownerId: "private1", listingId: "P4", status: "paid", item: { kind: "package", packageId: "sell-90", days: 90, amountZAR: 799 }, startsAt: ago(10).toISOString(), endsAt: new Date(Date.now() + 80 * DAY).toISOString(), graceDays: 7, clearingUntil: null, history: [] });
await P.publishCovered("private1", BY);
const p3 = await get("P3");
assert.equal(p3.status, "Under offer", "back to where it was");
assert.equal(p3.pausedBy, undefined);
assert.equal((await pkg("P3")).startsAt, p3Start, "its days started long ago and keep running");
assert.equal((await get("P4")).status, "Paused", "the owner's own pause stays");

// An agent: room appears, and the oldest approval goes first.
await db.doc("properties/G1").update({ status: "Paused", pausedBy: "owner", pausedAt: new Date().toISOString(), pausedFrom: "Published" });
assert.equal(await P.publishCovered("agent1", BY), 1);
assert.equal((await get("G4")).status, "Published", "approved first, live first");
assert.equal((await get("G5")).status, "Approved");
assert.equal((await get("G5")).waitingFor, "room");
assert.equal((await get("G6")).status, "Paused", "a moderator's pause stays");
assert.equal((await get("G1")).status, "Paused");

// A paid Team plan makes room; one past its grace falls back to Discovery.
const teamPlan = (endsAt) => ({ planId: "team", status: "paid", item: { kind: "plan", planId: "team", months: 1, amountZAR: 799 }, startsAt: ago(20).toISOString(), endsAt, graceDays: 7, clearingUntil: null, history: [] });
await db.doc("agent_plans/agent1").set(teamPlan(new Date(Date.now() + 10 * DAY).toISOString()));
assert.equal((await planScopeFor("agent1")).planId, "team");
assert.equal(await P.publishCovered("agent1", BY), 1);
assert.equal((await get("G5")).status, "Published");
await db.doc("agent_plans/agent1").set(teamPlan(ago(8).toISOString()));
assert.equal((await planScopeFor("agent1")).planId, "discovery", "past its grace");
await db.doc("agent_plans/agent1").set({ planId: "solo", status: "active" });
assert.equal((await planScopeFor("agent1")).planId, "solo", "a plan recorded before A3 still counts");

// An admin sets a plan for a number of months: a paid cover record.
await setAgentPlan("agent1", "team", null, 3, BY);
let rec = (await db.doc("agent_plans/agent1").get()).data();
assert.equal(rec.status, "paid");
assert.equal(rec.planId, "team");
assert.deepEqual(rec.item, { kind: "plan", planId: "team", months: 3, amountZAR: 2397 });
assert.ok(Date.parse(rec.endsAt) - Date.now() > 88 * DAY && Date.parse(rec.endsAt) - Date.now() < 93 * DAY, "3 months on");
assert.equal(rec.history.at(-1).to, "paid");
assert.equal((await planScopeFor("agent1")).planId, "team");
await setAgentPlan("agent1", "team", null, 1, BY);
rec = (await db.doc("agent_plans/agent1").get()).data();
assert.ok(Date.parse(rec.endsAt) - Date.now() > 118 * DAY, "another month runs on from the end");
await rejects(() => setAgentPlan("agent1", "team", null, 2, BY), /1, 3, 6 or 12 months/);
await setAgentPlan("agent1", null, null, 1, BY);
assert.equal((await planScopeFor("agent1")).planId, "discovery", "ended by an admin");
assert.equal((await db.doc("agent_plans/agent1").get()).data().history.length, 3, "the history stays");

// --- Send for review: on the server, with a package for a private lister.
const ESSENTIALS = { title: "A home", price: "1 500 000", description: "Light and quiet", city: "Durban", province: "KwaZulu-Natal", type: "House", beds: 3, baths: 2, image: "https://example.test/p.jpg" };
const privateToken = await signIn("private1@example.test", PW);
await seed("S1", { ownerId: "private1", status: "Draft", title: "", image: "" });
let r = await move(privateToken, "S1", { move: "submit" });
assert.equal(r.status, 409);
assert.match(r.body.error, /^Still needed: .*a headline.*a photo\.$/);
await seed("S2", { ownerId: "private1", status: "Needs changes", moderationFeedback: "Brighter photos", ...ESSENTIALS });
r = await move(privateToken, "S2", { move: "submit" });
assert.equal(r.status, 400);
assert.equal(r.body.error, "Choose a package to send it for review.");
assert.equal((await get("S2")).status, "Needs changes", "nothing changed");
r = await move(privateToken, "S2", { move: "submit", packageId: "rent-30" });
assert.equal(r.status, 400, "a sale listing takes a sale package");
r = await move(privateToken, "S2", { move: "submit", packageId: "sell-30" });
assert.equal(r.status, 200);
assert.equal(r.body.status, "Submitted");
const s2 = await get("S2");
assert.equal(s2.status, "Submitted");
assert.ok(s2.submittedAt);
assert.equal(s2.moderationFeedback, undefined, "reviewed on its own merits");
assert.equal((await pkg("S2")).item.packageId, "sell-30");
assert.equal((await audits("S2", "listing.submit")).length, 1);
// Sent back again: the package is already chosen, so it isn't asked for twice.
await db.doc("properties/S2").update({ status: "Needs changes" });
assert.equal((await move(privateToken, "S2", { move: "submit" })).status, 200);
// Agents on a plan and developers need no package.
await seed("G7", { ownerId: "agent1", status: "Draft", ...ESSENTIALS });
assert.equal((await move(await signIn("agent1@example.test", PW), "G7", { move: "submit" })).status, 200);
assert.equal(await pkg("G7"), undefined);
await seed("D2", { ownerId: "dev1", status: "Draft", ...ESSENTIALS });
assert.equal((await move(await signIn("dev1@example.test", PW), "D2", { move: "submit" })).status, 200);
// An agent awaiting verification lists privately, with a package.
await seed("U2", { ownerId: "agent2", status: "Draft", ...ESSENTIALS });
const unverified = await signIn("agent2@example.test", PW);
assert.equal((await move(unverified, "U2", { move: "submit" })).status, 400);
assert.equal((await move(unverified, "U2", { move: "submit", packageId: "sell-90" })).status, 200);
// What the wizard asks: whether a package is needed, and the listing's package.
const plan = async (token, query = "") => {
  const res = await PLAN(new Request(`http://localhost/api/account/plan${query}`, { headers: { Authorization: `Bearer ${token}` } }));
  return { status: res.status, body: await res.json() };
};
r = await plan(privateToken, "?listingId=S2");
assert.equal(r.body.needsPackage, true);
assert.deepEqual(r.body.package.item, { kind: "package", packageId: "sell-30", days: 30, amountZAR: 399 });
assert.equal(r.body.package.name, "Sell 30");
assert.equal(r.body.package.status, "not_paid");
assert.equal(r.body.package.label, "Not paid yet");
assert.equal((await plan(privateToken, "?listingId=G7")).body.package, null, "someone else's listing says nothing");
assert.equal((await plan(privateToken)).body.package, null);
assert.equal((await plan(await signIn("agent1@example.test", PW))).body.needsPackage, false);
assert.equal((await plan(unverified)).body.needsPackage, true);

// Only a draft or a listing sent back can be sent.
assert.match((await move(privateToken, "S2", { move: "submit" })).body.error, /already waiting for review/);

// --- Approval waits for cover (Task 4).
const MOD = { uid: "admin1", email: "admin1@example.test" };
// 1-2. A private listing sent with a package: approved, it waits for payment and isn't public.
assert.deepEqual(await decideListing("S2", "Approved", "", MOD), { status: "Approved", waitingFor: "payment" });
let s2a = await get("S2");
assert.equal(s2a.status, "Approved");
assert.equal(s2a.waitingFor, "payment");
assert.equal(s2a.publishedAt, undefined, "never live yet");
// 3. Marked paid: it goes live, and the package's 30 days start today.
const paid = setBillStatus(asCoverRecord(await pkg("S2")), "paid", { by: MOD.email, note: "EFT received" }, new Date());
assert.ok(paid.ok);
await db.doc("packages/S2").update({ status: paid.record.status, history: paid.record.history });
assert.equal(await P.publishCovered("private1", MOD), 1);
s2a = await get("S2");
assert.equal(s2a.status, "Published");
assert.ok(s2a.publishedAt);
assert.equal(s2a.waitingFor, undefined);
const s2pkg = await pkg("S2");
assert.ok(Math.abs(Date.parse(s2pkg.startsAt) - Date.now()) < 60_000, "starts today");
assert.equal(Date.parse(s2pkg.endsAt) - Date.parse(s2pkg.startsAt), 30 * DAY);
// 4. An agent at the limit: approved, it waits for room; their own pause makes room at once.
for (const id of ["H1", "H2", "H3"]) await seed(id, { ownerId: "agent3", status: "Published" });
await seed("H4", { ownerId: "agent3", status: "Submitted", ...ESSENTIALS });
assert.deepEqual(await decideListing("H4", "Approved", "", MOD), { status: "Approved", waitingFor: "room" });
assert.equal((await get("H4")).waitingFor, "room");
const agent3 = await signIn("agent3@example.test", PW);
assert.equal((await move(agent3, "H1", { move: "pause" })).status, 200);
assert.equal((await get("H4")).status, "Published", "live as soon as there is room");
assert.equal((await get("H1")).status, "Paused");
assert.equal((await get("H1")).pausedBy, "owner", "the owner's pause stays");
// Withdrawing frees room too.
await seed("H5", { ownerId: "agent3", status: "Submitted", ...ESSENTIALS });
assert.equal((await decideListing("H5", "Approved", "", MOD)).waitingFor, "room");
assert.equal((await move(agent3, "H2", { move: "withdraw" })).status, 200);
assert.equal((await get("H5")).status, "Published");
// Sold or let frees room too.
await seed("H6", { ownerId: "agent3", status: "Submitted", ...ESSENTIALS });
assert.equal((await decideListing("H6", "Approved", "", MOD)).waitingFor, "room");
await recordSale({ uid: "agent3", admin: false, email: "agent3@example.test", role: "agent", developer: false }, "H3", { price: 1_400_000, soldOn: "2026-12-14", pricePublic: false });
assert.equal((await get("H3")).status, "Sold");
assert.equal((await get("H6")).status, "Published");
// And so does a moderator taking one out of search.
await seed("H7", { ownerId: "agent3", status: "Submitted", ...ESSENTIALS });
assert.equal((await decideListing("H7", "Approved", "", MOD)).waitingFor, "room");
const devCaller = { uid: "dev1", email: "dev1@example.test", role: "developer", testingAs: null, secondFactor: false, twoStepMissing: false };
await Console.actOnListing("H4", "pause", "Photos show another home", devCaller);
assert.equal((await get("H7")).status, "Published");
assert.match(await Console.actOnListing("H8missing", "approve", "", devCaller).catch((e) => e.message), /not found|no longer exists/);

// 5. A moderator's pause never comes back through publishCovered, even when paid.
await seed("P5", { ownerId: "private1", status: "Paused", pausedBy: "moderator", pausedAt: ago(1).toISOString(), pausedFrom: "Published" });
await db.doc("packages/P5").set({ ownerId: "private1", listingId: "P5", status: "paid", item: { kind: "package", packageId: "sell-30", days: 30, amountZAR: 399 }, startsAt: ago(5).toISOString(), endsAt: new Date(Date.now() + 25 * DAY).toISOString(), graceDays: 7, clearingUntil: null, history: [] });
await P.publishCovered("private1", MOD);
assert.equal((await get("P5")).status, "Paused");
// 6. Proof of payment with a clearing deadline: live until the deadline, then not covered.
await seed("P6", { ownerId: "private1", status: "Approved", waitingFor: "payment", moderatedAt: ago(1) });
const clearingUntil = new Date(Date.now() + DAY).toISOString();
await db.doc("packages/P6").set({ ownerId: "private1", listingId: "P6", status: "proof_uploaded", item: { kind: "package", packageId: "sell-30", days: 30, amountZAR: 399 }, startsAt: null, endsAt: null, graceDays: 7, clearingUntil, history: [] });
await P.publishCovered("private1", MOD);
assert.equal((await get("P6")).status, "Published", "allowed while clearing");
assert.ok((await pkg("P6")).startsAt, "its days start on its first day live");
assert.equal((await P.listingCover({ id: "P6", ownerId: "private1" }, new Date(Date.now() + 2 * DAY))).covered, false, "past the deadline");
// 7. A developer's listing: approved straight to live, no package.
assert.deepEqual(await decideListing("D2", "Approved", "", MOD), { status: "Published", waitingFor: null });
assert.equal(await pkg("D2"), undefined);

console.log("payments end to end: all assertions passed");
process.exit(0);
