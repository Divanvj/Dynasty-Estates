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
const auth = adminAuth();
const db = adminDb();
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
for (const uid of ["dev1", "private1", "agent1", "agent2"]) await auth.createUser({ uid, email: `${uid}@example.test`, password: PW });
await auth.setCustomUserClaims("dev1", { role: "developer", developer: true });
await auth.setCustomUserClaims("agent1", { role: "agent" });
await auth.setCustomUserClaims("agent2", { role: "agent" });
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

console.log("payments end to end: all assertions passed");
process.exit(0);
