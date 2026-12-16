// End-to-end check of payment cover (lister console A3) against the Auth,
// Firestore and Storage emulators: which listings a plan or package covers, choosing a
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
const Pay = await import("../../src/lib/server/console-payments.ts");
const { actOnEnquiry } = await import("../../src/lib/server/console-enquiries.ts");
const { setBillStatus, asCoverRecord } = await import("../../src/lib/payments.ts");
const { PUT } = await import("../../src/app/api/listings/[id]/status/route.ts");
const { listingScore, scoreInputFromDoc } = await import("../../src/lib/listing-score.ts");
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
for (const uid of ["dev1", "private1", "agent1", "agent2", "agent3", "agent4", "admin1"]) await auth.createUser({ uid, email: `${uid}@example.test`, password: PW });
await auth.setCustomUserClaims("dev1", { role: "developer", developer: true });
await auth.setCustomUserClaims("agent1", { role: "agent" });
await auth.setCustomUserClaims("agent2", { role: "agent" });
await auth.setCustomUserClaims("agent3", { role: "agent" });
await auth.setCustomUserClaims("admin1", { role: "admin" });
await db.doc("practitioners/agent3").set({ status: "verified", fullName: "Agent Three" });
await auth.setCustomUserClaims("agent4", { role: "agent" });
await db.doc("practitioners/agent4").set({ status: "verified", fullName: "Agent Four" });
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
// The score is the server's (item 2.7): the browser may no longer write it.
assert.equal(s2.qualityScore, listingScore(scoreInputFromDoc(s2)).score, "the server records the listing score");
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
// Firestore ids may hold "-" and "_" (as LISTING_ID_PATTERN allows).
await seed("S-3_x", { ownerId: "private1", status: "Draft", ...ESSENTIALS });
await P.choosePackage("S-3_x", "sell-90", BY);
assert.equal((await plan(privateToken, "?listingId=S-3_x")).body.package?.name, "Sell 90", "a listing id with - or _ still finds its package");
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

// --- The admin's payment controls (Task 5).
const ADMIN = { uid: "admin1", email: "admin1@example.test", role: "admin", testingAs: null, secondFactor: false, twoStepMissing: false };
const payAct = (kind, id, action) => Pay.actOnPayment(kind, id, action, ADMIN);
const status400 = async (fn, pattern) => {
  await assert.rejects(fn, (e) => { assert.equal(e.status, 400, e.message); if (pattern) assert.match(e.message, pattern); return true; });
};
const payAudits = async (resource, action) =>
  (await db.collection("audit_logs").where("resource", "==", resource).get()).docs.map((d) => d.data()).filter((a) => a.action === action);
const mails = async (kind) => (await db.collection("mail_log").where("kind", "==", kind).get()).docs.map((d) => d.data());
await seed("B1", { ownerId: "private1", status: "Approved", waitingFor: "payment", moderatedAt: ago(1), ...ESSENTIALS });
await P.choosePackage("B1", "sell-90", BY);
await status400(() => payAct("package", "B1", { do: "status", to: "invoice_sent", note: " " }), /Add a note/);
await status400(() => payAct("package", "B1", { do: "status", to: "lost" , note: "x" }));
await assert.rejects(() => payAct("package", "nope", { do: "status", to: "paid", note: "x" }), (e) => e.status === 404);
await status400(() => payAct("package", "a/b", { do: "status", to: "paid", note: "x" }));
assert.match(await payAct("package", "B1", { do: "status", to: "invoice_sent", note: "Invoice e-mailed" }), /Invoice sent/);
let b1 = await pkg("B1");
assert.equal(b1.status, "invoice_sent");
assert.equal(b1.history.at(-1).note, "Invoice e-mailed");
assert.equal(b1.history.at(-1).by, "admin1@example.test");
assert.equal((await payAudits("packages/B1", "payment.status")).length, 1);
assert.equal((await db.collection("console_events").where("action", "==", "payments.status").get()).size, 1);
assert.equal((await mails("payment_update")).length, 1, "the lister is e-mailed");
// Listing ids and uids may hold "-" and "_".
await seed("B-2_x", { ownerId: "private1", status: "Approved", waitingFor: "payment", moderatedAt: ago(1), ...ESSENTIALS });
await P.choosePackage("B-2_x", "sell-30", BY);
assert.match(await payAct("package", "B-2_x", { do: "status", to: "invoice_sent", note: "Invoice e-mailed" }), /Invoice sent/);
// Allow while clearing: live now, until the deadline (3 working days by default).
await payAct("package", "B1", { do: "status", to: "proof_uploaded", note: "Proof shown on a call" });
b1 = await pkg("B1");
assert.ok(Date.parse(b1.clearingUntil) - Date.now() >= 3 * DAY - 60_000, "3 working days at least");
assert.equal((await get("B1")).status, "Published", "publishCovered ran");
await payAct("package", "B1", { do: "status", to: "paid", note: "EFT cleared" });
b1 = await pkg("B1");
assert.equal(b1.status, "paid");
assert.equal(Date.parse(b1.endsAt) - Date.parse(b1.startsAt), 90 * DAY);
await status400(() => payAct("package", "B1", { do: "dates", endsAt: b1.endsAt, graceDays: 61, note: "x" }), /0 to 60/);
const newEnd = new Date(Date.now() + 5 * DAY).toISOString();
await payAct("package", "B1", { do: "dates", endsAt: newEnd, graceDays: 3, note: "Agreed a shorter run" });
b1 = await pkg("B1");
assert.equal(b1.endsAt, newEnd);
assert.equal(b1.graceDays, 3);
assert.equal((await payAudits("packages/B1", "payment.dates")).length, 1);
// A plan: billed from a request, then paid for a period.
await db.doc("support_requests/pr1").set({ userId: "agent4", userEmail: "agent4@example.test", topic: "package", packageId: "solo", status: "new", createdAt: new Date() });
assert.match(await actOnEnquiry("package", "pr1", { action: "activatePlan", planId: "solo", months: 1 }, ADMIN), /Billed/);
assert.equal((await db.doc("support_requests/pr1").get()).get("status"), "closed");
let plan4 = (await db.doc("agent_plans/agent4").get()).data();
assert.equal(plan4.status, "not_paid");
assert.deepEqual(plan4.item, { kind: "plan", planId: "solo", months: 1, amountZAR: 399 });
assert.equal((await planScopeFor("agent4")).planId, "discovery", "not paid yet");
await status400(() => payAct("plan", "agent4", { do: "status", to: "paid", months: 2, note: "Paid" }), /1, 3, 6 or 12/);
await payAct("plan", "agent4", { do: "status", to: "paid", months: 3, note: "Paid for 3 months" });
plan4 = (await db.doc("agent_plans/agent4").get()).data();
assert.equal(plan4.planId, "solo");
assert.ok(Date.parse(plan4.endsAt) - Date.now() > 88 * DAY);
assert.equal((await planScopeFor("agent4")).planId, "solo");
// Billing a bigger plan keeps the one in force until it is paid.
await payAct("plan", "agent4", { do: "item", planId: "team", months: 1, note: "Moving up to Team" });
plan4 = (await db.doc("agent_plans/agent4").get()).data();
assert.equal(plan4.item.planId, "team");
assert.equal(plan4.status, "not_paid");
assert.equal((await planScopeFor("agent4")).planId, "solo");
assert.equal((await payAudits("agent_plans/agent4", "payment.item")).length, 2, "billed from the request, then moved up to Team");
// While proof of payment is being checked, what is billed can't change: the
// clearing plan would otherwise hand over the new plan's room unpaid.
await payAct("plan", "agent4", { do: "status", to: "proof_uploaded", note: "Proof shown" });
assert.equal((await planScopeFor("agent4")).planId, "team", "clearing: the billed plan applies");
const clearingRefusal = (e) => { assert.equal(e.status, 409, e.message); assert.match(e.message, /proof of payment is being checked/i); return true; };
await assert.rejects(() => payAct("plan", "agent4", { do: "item", planId: "agency", months: 1, note: "x" }), clearingRefusal);
await db.doc("support_requests/pr2").set({ userId: "agent4", userEmail: "agent4@example.test", topic: "package", packageId: "agency", status: "new", createdAt: new Date() });
await assert.rejects(() => actOnEnquiry("package", "pr2", { action: "activatePlan", planId: "agency", months: 1 }, ADMIN), clearingRefusal);
plan4 = (await db.doc("agent_plans/agent4").get()).data();
assert.equal(plan4.item.planId, "team");
assert.equal(plan4.status, "proof_uploaded");
assert.equal((await db.doc("support_requests/pr2").get()).get("status"), "new", "the request stays open");
// The list: open bills first.
const list = await Pay.listPayments();
assert.ok(list.rows.some((r) => r.kind === "plan" && r.id === "agent4" && r.ownerName === "Agent Four"));
const b1row = list.rows.find((r) => r.kind === "package" && r.id === "B1");
assert.equal(b1row.listingTitle, "A home");
assert.equal(b1row.live, 1);
const firstClosed = list.rows.findIndex((r) => !r.open);
assert.ok(list.rows.slice(firstClosed === -1 ? list.rows.length : firstClosed).every((r) => !r.open), "open bills come first");
assert.equal(list.openCount, list.rows.filter((r) => r.open).length);

// --- Proof of payment (Task 6). Needs the Storage emulator as well.
assert.ok(process.env.FIREBASE_STORAGE_EMULATOR_HOST, "run with --only auth,firestore,storage");
process.env.MAIL_ALERTS_TO = "ops@example.test";
const { getStorage } = await import("firebase-admin/storage");
const { bucketName } = await import("../../src/lib/server/storage-cleanup.ts");
const { POST: PROOF } = await import("../../src/app/api/account/payments/proof/route.ts");
const { GET: OPEN_PROOF } = await import("../../src/app/api/console/payments/proof/route.ts");
const { adminApp } = await import("../../src/lib/server/firebase-admin.ts");
const bucket = getStorage(adminApp()).bucket(bucketName());
const proofPath = (uid, n, ext = "pdf") => `payments/${uid}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.${ext}`;
const putFile = (path, contentType = "application/pdf") => bucket.file(path).save(Buffer.from("%PDF-1.4\n%%EOF\n"), { contentType });
const sendProof = async (token, body) => {
  const res = await PROOF(new Request("http://localhost/api/account/payments/proof", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
await seed("C1", { ownerId: "private1", status: "Approved", waitingFor: "payment", moderatedAt: ago(1), ...ESSENTIALS });
await P.choosePackage("C1", "sell-90", BY);
await putFile(proofPath("private1", 1));
await putFile(proofPath("private1", 2), "image/png");
await putFile(proofPath("private1", 3), "text/html");
await putFile(proofPath("agent1", 4));
const agent1Token = await signIn("agent1@example.test", PW);
assert.equal((await sendProof("", { kind: "package", id: "C1", path: proofPath("private1", 1) })).status, 401);
assert.equal((await sendProof(agent1Token, { kind: "package", id: "C1", path: proofPath("agent1", 4), name: "slip.pdf" })).status, 403, "someone else's package");
assert.equal((await sendProof(privateToken, { kind: "plan", id: "agent4", path: proofPath("private1", 1), name: "slip.pdf" })).status, 403, "someone else's plan");
assert.equal((await sendProof(privateToken, { kind: "package", id: "C1", path: proofPath("agent1", 4), name: "slip.pdf" })).status, 400, "a file outside the caller's folder");
assert.equal((await sendProof(privateToken, { kind: "package", id: "C1", path: "listing-photos/private1/x.jpg", name: "x" })).status, 400);
assert.match((await sendProof(privateToken, { kind: "package", id: "C1", path: proofPath("private1", 9), name: "x" })).body.error, /didn't finish uploading/);
assert.equal((await sendProof(privateToken, { kind: "package", id: "C1", path: proofPath("private1", 3), name: "x" })).status, 400, "stored with another content type");
assert.equal((await sendProof(privateToken, { kind: "package", id: "S1", path: proofPath("private1", 1), name: "x" })).status, 404, "no package chosen");
r = await sendProof(privateToken, { kind: "package", id: "C1", path: proofPath("private1", 1), name: "EFT confirmation.pdf" });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.label, "Proof of payment received");
let c1 = await pkg("C1");
assert.equal(c1.status, "proof_uploaded");
assert.equal(c1.clearingUntil, null, "nothing goes live until an admin acts");
assert.deepEqual((({ path, name, contentType, by }) => ({ path, name, contentType, by }))(c1.proofs[0]), { path: proofPath("private1", 1), name: "EFT confirmation.pdf", contentType: "application/pdf", by: "private1@example.test" });
assert.equal(c1.history.at(-1).to, "proof_uploaded");
assert.equal(c1.history.at(-1).by, "private1@example.test");
assert.equal((await get("C1")).status, "Approved", "still waiting for an admin");
assert.equal((await payAudits("packages/C1", "payment.proof")).length, 1);
assert.equal((await mails("payment_admin")).length, 1, "the admins are e-mailed");
assert.equal((await sendProof(privateToken, { kind: "package", id: "C1", path: proofPath("private1", 1), name: "again" })).status, 409, "the same file twice");
// A second file while it is being checked is added; the status stays.
assert.equal((await sendProof(privateToken, { kind: "package", id: "C1", path: proofPath("private1", 2), name: "Slip.png" })).status, 200);
c1 = await pkg("C1");
assert.equal(c1.proofs.length, 2);
assert.equal(c1.status, "proof_uploaded");
// Paid: nothing more to send.
await payAct("package", "C1", { do: "status", to: "paid", note: "Cleared" });
await putFile(proofPath("private1", 5));
assert.equal((await sendProof(privateToken, { kind: "package", id: "C1", path: proofPath("private1", 5), name: "x" })).status, 409);
// The console opens it as a download, and records the opening.
const devToken = await signIn("dev1@example.test", PW);
const openProof = (token, path) => OPEN_PROOF(new Request(`http://localhost/api/console/payments/proof?path=${encodeURIComponent(path)}`, { headers: { Authorization: `Bearer ${token}` } }));
const opened = await openProof(devToken, proofPath("private1", 1));
assert.equal(opened.status, 200);
assert.match(opened.headers.get("content-disposition"), /^attachment/);
assert.equal(opened.headers.get("content-type"), "application/pdf");
assert.match(Buffer.from(await opened.arrayBuffer()).toString(), /^%PDF/);
assert.equal((await db.collection("console_events").where("action", "==", "payments.openProof").get()).size, 1);
assert.equal((await openProof(devToken, "listing-photos/private1/x.jpg")).status, 400);
assert.equal((await openProof(devToken, proofPath("private1", 8))).status, 404);
assert.equal((await openProof(privateToken, proofPath("private1", 1))).status, 403, "only the console");

// --- What the lister sees (Task 7): GET /api/account/payments.
const { GET: MY_PAYMENTS } = await import("../../src/app/api/account/payments/route.ts");
const myPayments = async (token) => {
  const res = await MY_PAYMENTS(new Request("http://localhost/api/account/payments", { headers: token ? { Authorization: `Bearer ${token}` } : {} }));
  return { status: res.status, body: await res.json() };
};
assert.equal((await myPayments("")).status, 401);
const mine = (await myPayments(privateToken)).body;
assert.equal(mine.needsPackage, true);
assert.equal(mine.plan, null);
const c1Panel = mine.packages.find((p) => p.listingId === "C1");
assert.equal(c1Panel.title, "A home");
assert.equal(c1Panel.itemName, "Sell 90");
assert.equal(c1Panel.label, "Paid");
assert.equal(c1Panel.canUpload, false, "nothing to pay");
assert.deepEqual(c1Panel.proofs.map((p) => p.name), ["EFT confirmation.pdf", "Slip.png"]);
assert.equal(c1Panel.proofs[0].path, undefined, "file paths stay on the server");
const b2Panel = mine.packages.find((p) => p.listingId === "B-2_x");
assert.equal(b2Panel.label, "Invoice sent");
assert.equal(b2Panel.canUpload, true);
assert.ok(mine.packages.every((p) => typeof p.listingStatus === "string"));
assert.ok(!(await myPayments(await signIn("agent1@example.test", PW))).body.packages.some((p) => p.listingId === "C1"), "only the caller's own");
const agent4Token = await signIn("agent4@example.test", PW);
const agentView = (await myPayments(agent4Token)).body;
assert.equal(agentView.needsPackage, false);
assert.equal(agentView.plan.bill.itemName, "Team plan, 1 month");
assert.equal(agentView.plan.bill.label, "Live while your payment clears");
assert.equal(agentView.plan.bill.canUpload, true);
assert.equal(agentView.plan.planName, "Team", "while clearing, the billed plan is in force");
assert.equal(typeof agentView.plan.live, "number");
assert.equal(agentView.plan.limit, 25);
const agent1View = (await myPayments(await signIn("agent1@example.test", PW))).body;
assert.ok(Object.hasOwn(agent1View.plan, "bill"), "every agent on a plan sees it, billed or not");
// A plan recorded before payments (status "active", nothing itemised) names the plan.
await db.doc("agent_plans/agent3").set({ planId: "starter", status: "active" });
const agent3View = (await myPayments(await signIn("agent3@example.test", PW))).body;
assert.equal(agent3View.plan.bill.itemName, "Starter plan");
assert.equal(agent3View.plan.bill.label, "Paid");
assert.equal(agent3View.plan.bill.canUpload, false);
// The console names it the same way.
const agent3Row = (await Pay.listPayments()).rows.find((r) => r.kind === "plan" && r.id === "agent3");
assert.equal(agent3Row.itemName, "Starter plan");
assert.equal(typeof agent1View.plan.planName, "string");

// ---- Fixes from the final review.
for (const uid of ["agent5", "agent6", "agentP", "agentM", "private5"]) await auth.createUser({ uid, email: `${uid}@example.test`, password: PW });
for (const uid of ["agent5", "agent6", "agentP", "agentM"]) {
  await auth.setCustomUserClaims(uid, { role: "agent" });
  await db.doc(`practitioners/${uid}`).set({ status: "verified", fullName: uid });
}
const planOf = async (uid) => (await planScopeFor(uid)).planId;

// 1. A plan recorded before payments has no end date: billing it keeps it in force until paid.
await db.doc("agent_plans/agent5").set({ planId: "solo", status: "active" });
assert.equal(await planOf("agent5"), "solo");
await Pay.billPlan("agent5", "team", 1, null, ADMIN);
assert.equal(await planOf("agent5"), "solo", "billing an upgrade keeps the plan in force");
await Pay.actOnPayment("plan", "agent5", { do: "status", to: "invoice_sent", note: "Invoice INV-1 sent" }, ADMIN);
assert.equal(await planOf("agent5"), "solo", "an invoice out keeps the plan in force");
await Pay.actOnPayment("plan", "agent5", { do: "item", planId: "solo", months: 3, note: "Renew Solo instead" }, ADMIN);
assert.equal(await planOf("agent5"), "solo", "another item keeps it too");
await Pay.actOnPayment("plan", "agent5", { do: "status", to: "paid", months: 3, note: "EFT seen" }, ADMIN);
const a5 = (await db.doc("agent_plans/agent5").get()).data();
assert.deepEqual([a5.status, a5.openEnded, typeof a5.endsAt, await planOf("agent5")], ["paid", false, "string", "solo"], "paid: a dated period");

// 3. Setting a plan in the console keeps its proofs and puts listings waiting for room live; ending it ends a clearing allowance too.
await P.setPlanAndPublish("agent6", "starter", null, 1, BY);
for (const id of ["H1", "H2", "H3", "H4", "H5"]) await seed(id, { ownerId: "agent6", status: "Published", publishedAt: ago(10) });
await seed("H6", { ownerId: "agent6", status: "Approved", waitingFor: "room", moderatedAt: ago(1) });
const proof6 = { path: "payments/agent6/0f0e0d0c-0b0a-4090-8070-605040302010.pdf", name: "slip.pdf", contentType: "application/pdf", size: 10, at: new Date().toISOString(), by: "agent6" };
await db.doc("agent_plans/agent6").update({ proofs: [proof6] });
await P.setPlanAndPublish("agent6", "solo", null, 1, BY);
assert.equal((await get("H6")).status, "Published", "a bigger plan puts a listing waiting for room live");
assert.deepEqual((await db.doc("agent_plans/agent6").get()).get("proofs"), [proof6], "setting a plan keeps the proofs");
await Pay.actOnPayment("plan", "agent6", { do: "item", planId: "team", months: 1, note: "Upgrade" }, ADMIN);
await Pay.actOnPayment("plan", "agent6", { do: "status", to: "proof_uploaded", note: "Allowed while clearing" }, ADMIN);
assert.equal(await planOf("agent6"), "team", "while clearing, the plan being paid for");
await P.setPlanAndPublish("agent6", null, null, 1, BY);
assert.equal(await planOf("agent6"), "discovery", "ending the plan ends the clearing allowance");

// 4. An agency member's listing waiting for room goes live when the principal's plan grows.
await db.doc("agencies/agentP").set({ name: "P Realty", principalUid: "agentP", ppraFirmNumber: "", createdAt: new Date() });
await db.doc("agency_members/agentP_agentM").set({ principalUid: "agentP", memberUid: "agentM", name: "M", email: "agentM@example.test", joinedAt: new Date() });
await P.setPlanAndPublish("agentP", "starter", null, 1, BY);
for (const id of ["J1", "J2", "J3"]) await seed(id, { ownerId: "agentP", status: "Published", publishedAt: ago(10) });
for (const id of ["J4", "J5"]) await seed(id, { ownerId: "agentM", status: "Published", publishedAt: ago(10) });
await seed("J6", { ownerId: "agentM", status: "Approved", waitingFor: "room", moderatedAt: ago(1) });
assert.equal((await P.listingCover({ id: "J6", ownerId: "agentM" })).waitingFor, "room", "the agency's 5 are live");
await P.setPlanAndPublish("agentP", "solo", null, 1, BY);
assert.equal((await get("J6")).status, "Published", "the member's listing goes live on the principal's bigger plan");

// 5. An approved listing waiting for payment with no package: its lister chooses one on the listing page.
const { POST: CHOOSE } = await import("../../src/app/api/account/payments/package/route.ts");
const choose = async (token, body) => {
  const res = await CHOOSE(new Request("http://localhost/api/account/payments/package", {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() };
};
await seed("Q1", { ownerId: "private5", status: "Approved", waitingFor: "payment", moderatedAt: ago(1), listingType: "rent" });
const private5Token = await signIn("private5@example.test", PW);
assert.equal((await choose("", { listingId: "Q1", packageId: "rent-30" })).status, 401);
assert.equal((await choose(privateToken, { listingId: "Q1", packageId: "rent-30" })).status, 404, "someone else's listing");
assert.equal((await choose(private5Token, { listingId: "Q1", packageId: "sell-90" })).status, 400, "a sale package for a rental");
const chosen = await choose(private5Token, { listingId: "Q1", packageId: "rent-30" });
assert.equal(chosen.status, 200);
assert.deepEqual([(await pkg("Q1")).status, (await pkg("Q1")).item.packageId], ["not_paid", "rent-30"]);
assert.equal((await myPayments(private5Token)).body.packages.find((x) => x.listingId === "Q1").itemName, "Rent 30");
await db.doc("packages/Q1").update({ status: "paid" });
assert.equal((await choose(private5Token, { listingId: "Q1", packageId: "rent-90" })).status, 409, "a paid package can't change");
await seed("Q2", { ownerId: "agent6", status: "Approved", waitingFor: "room", moderatedAt: ago(1) });
assert.equal((await choose(await signIn("agent6@example.test", PW), { listingId: "Q2", packageId: "sell-90" })).status, 409, "an agent on a plan doesn't buy packages");

console.log("payments end to end: all assertions passed");
process.exit(0);
