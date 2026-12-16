// Firestore security-rule tests (S1-4), against the local Firestore emulator.
//
//   npm run test:rules
//
// which runs this file inside `firebase emulators:exec --only firestore`, so
// the emulator loads ./firestore.rules from firebase.json. Nothing here
// touches the live project: the project id starts with "demo-", which the
// emulator treats as offline-only.
//
// Each check signs in as someone (an emulator test token carrying the same
// `role` claim the app sets), tries one read or write, and states whether the
// rules should allow it. Data is seeded over the emulator's REST API with the
// "owner" bearer token, which bypasses the rules.
//
// `gap()` records something the rules currently allow but should not. Gaps
// are printed and do not fail the run (they need a rules change and a deploy,
// which the owner decides on); set RULES_STRICT=1 to make them fail too.

import { initializeApp } from "firebase/app";
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

const PROJECT = process.env.GCLOUD_PROJECT || "demo-dynasty-rules";
// "localhost" (what emulators:exec sets) resolves to IPv6 first in Node on
// Windows, where the emulator is not listening.
const [HOST, PORT] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").replace(/^localhost:/, "127.0.0.1:").split(":");
const BASE = `http://${HOST}:${PORT}`;
const DOCS = `${BASE}/v1/projects/${PROJECT}/databases/(default)/documents`;

// ---------------------------------------------------------------- seeding

function toValue(v) {
  if (v === null) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
  throw new Error(`cannot seed ${typeof v}`);
}

async function seed(path, data) {
  const res = await fetch(`${DOCS}/${path}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }),
  });
  if (!res.ok) throw new Error(`seed ${path}: ${res.status} ${await res.text()}`);
}

async function clearDatabase() {
  const res = await fetch(`${BASE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  if (!res.ok) throw new Error(`clear: ${res.status}`);
}

// ---------------------------------------------------------------- clients

let appCount = 0;
/** A Firestore client signed in as `uid` with optional claims; no uid = signed out. */
function as(uid, claims = {}) {
  const app = initializeApp({ projectId: PROJECT, apiKey: "test" }, `rules-${appCount++}`);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, HOST, Number(PORT), uid ? { mockUserToken: { sub: uid, user_id: uid, ...claims } } : undefined);
  return db;
}

const results = [];
const gaps = [];

const TIMEOUT_MS = 10000;
async function attempt(fn) {
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timed out")), TIMEOUT_MS)),
    ]);
    return { allowed: true };
  } catch (error) {
    const code = String(error?.code ?? error);
    if (!code.includes("permission-denied")) return { allowed: false, unexpected: `${code}: ${error?.message ?? ""}` };
    return { allowed: false };
  }
}

/** The rules should allow (`true`) or refuse (`false`) this. */
async function check(label, shouldAllow, fn) {
  if (process.env.RULES_VERBOSE) console.log("…", label);
  const r = await attempt(fn);
  const ok = r.allowed === shouldAllow && !r.unexpected;
  results.push({ ok, label: `${shouldAllow ? "allow" : "deny "}  ${label}`, note: r.unexpected });
}

/** Should be refused, but today's rules allow it. Reported, not failed (unless RULES_STRICT=1). */
async function gap(label, fn) {
  const r = await attempt(fn);
  if (r.allowed) gaps.push(label);
  else results.push({ ok: !r.unexpected, label: `deny   ${label} (gap closed)`, note: r.unexpected });
}

// ---------------------------------------------------------------- people

const stranger = as(null);
const buyer = as("buyer1", { email: "buyer1@example.test" });
const buyer2 = as("buyer2", { email: "buyer2@example.test" });
const seller = as("seller1", { role: "seller", email: "seller1@example.test" });
const seller2 = as("seller2", { role: "seller", email: "seller2@example.test" });
// seller1 on a developer account (never billed). Any signed-in account may
// start a draft since lister console A3; used wherever a check is about what
// a listing may contain rather than about who may start one.
const devSeller = as("seller1", { role: "seller", developer: true, email: "seller1@example.test" });
const agent = as("agentA", { role: "agent", email: "agenta@example.test" });
const agentB = as("agentB", { role: "agent", email: "agentb@example.test" });
const principal = as("principal1", { role: "agent", email: "principal1@example.test" });
const member = as("member1", { role: "agent", email: "member1@example.test" });
const invitee = as("invitee1", { role: "agent", email: "invitee1@example.test" });
const admin = as("admin1", { role: "admin", email: "admin1@example.test" });
// Reviews listings and reads the audit trail; nothing else (item 1.3).
const moderator = as("mod1", { role: "moderator", email: "mod1@example.test" });
// agentA on a developer account (never billed).
const devAgent = as("agentA", { role: "agent", developer: true, email: "agenta@example.test" });
// A role claim the app never issues: it must not count as anything.
const fakeRole = as("faker1", { role: "superuser", email: "faker1@example.test" });

const now = serverTimestamp;
const past = Timestamp.fromDate(new Date("2026-01-01T00:00:00Z"));

// ---------------------------------------------------------------- seed data

await clearDatabase();

await seed("properties/pub1", { ownerId: "seller1", status: "Published", title: "Published home", price: "R 1 000 000" });
await seed("properties/draft1", { ownerId: "seller1", status: "Draft", title: "Seller draft" });
await seed("properties/sub1", { ownerId: "seller1", status: "Submitted", title: "Awaiting review" });
await seed("properties/agentPub", { ownerId: "agentA", status: "Published", title: "Agent listing" });
await seed("properties/memberPub", { ownerId: "member1", status: "Published", title: "Member listing" });
// Lister console A2: pause and withdraw go through the server, which writes why.
await seed("properties/sellerPaused", { ownerId: "seller1", status: "Paused", pausedBy: "moderator", title: "Taken out by Dynasty" });
await seed("properties/agentPaused", { ownerId: "agentA", status: "Paused", pausedBy: "owner", pausedFrom: "Published", title: "Paused by its agent" });
await seed("properties/memberPaused", { ownerId: "member1", status: "Paused", pausedBy: "owner", title: "Member's paused listing" });
await seed("properties/sellerArchived", { ownerId: "seller1", status: "Archived", archivedReason: "withdrawn", title: "Withdrawn" });
await seed("properties/adminPause", { ownerId: "seller2", status: "Published", title: "Admin pauses" });
await seed("properties/agentPausedMandate", { ownerId: "agentA", status: "Paused", pausedBy: "moderator", title: "Paused, no mandate yet" });
await seed("properties/agentArchivedMandate", { ownerId: "agentA", status: "Archived", archivedReason: "withdrawn", title: "Withdrawn, no mandate yet" });
await seed("properties/sellerCopy", { ownerId: "seller1", status: "Draft", copiedFrom: "pub1", title: "A copy" });
// Lister console A3: sending for review and going live are the server's moves.
await seed("properties/sellerPub2", { ownerId: "seller1", status: "Published", title: "Live, to be redrafted" });
await seed("properties/agentNeedsChanges", { ownerId: "agentA", status: "Needs changes", title: "Sent back" });
await seed("properties/agentApproved", { ownerId: "agentA", status: "Approved", waitingFor: "payment", title: "Approved, not paid" });
await seed("packages/draft1", { ownerId: "seller1", status: "not_paid" });
await seed("invoices/inv1", { ownerId: "seller1", number: "INV-0001" });
await seed("counters/invoices", { next: 2 });
await seed("physical_properties/phys1", { ownerId: "seller1", bedrooms: 3 });

await seed("users/buyer1", { displayName: "Buyer One" });
await seed("users/buyer1/savedProperties/pub1", { propertyId: "pub1" });

await seed("applications/app1", { applicantId: "buyer1", propertyId: "pub1", ownerId: "seller1", creditConsent: true, status: "submitted", idNumber: "test-only" });
// On a member agent's listing, so the agency principal can read it.
await seed("applications/appMember", { applicantId: "buyer1", propertyId: "memberPub", ownerId: "member1", creditConsent: true, status: "submitted", idNumber: "test-only" });
await seed("applications/appWithdrawn", { applicantId: "buyer1", propertyId: "pub1", ownerId: "seller1", creditConsent: true, status: "withdrawn", idNumber: "test-only" });

const enq = (ownerId, status, extra = {}) => ({ userId: "buyer1", userEmail: "buyer1@example.test", ownerId, propertyId: "pub1", status, notes: "Hello", ...extra });
await seed("inquiries/sellerNew", enq("seller1", "new"));
await seed("inquiries/sellerNew2", enq("seller1", "new"));
await seed("inquiries/agentNew", enq("agentA", "new", { propertyId: "agentPub" }));
await seed("inquiries/agentNew2", enq("agentA", "new", { propertyId: "agentPub" }));
await seed("inquiries/agentNew3", enq("agentA", "new", { propertyId: "agentPub" }));
await seed("inquiries/agentReplied", enq("agentA", "contacted", { propertyId: "agentPub", firstRespondedAt: new Date("2026-11-10T10:00:00Z") }));
await seed("inquiries/memberNew", enq("member1", "new", { propertyId: "memberPub" }));
await seed("inquiries/memberNew2", enq("member1", "new", { propertyId: "memberPub" }));
await seed("inquiries/agentBNew", enq("agentB", "new"));

await seed("photo_fingerprints/fp1", { hash: "0123456789abcdef", bands: ["a", "b", "c", "d"], ownerId: "seller1", listingId: "pub1", createdAt: new Date() });

await seed("collections/col1", { ownerId: "buyer1", title: "My shortlist", propertyIds: ["pub1"], members: [], votes: {}, comments: [] });

await seed("support_requests/sr1", { userId: "buyer1", userEmail: "buyer1@example.test", message: "Help", status: "new", createdAt: new Date() });

await seed("practitioners/agentA", { fullName: "Agent A", email: "agenta@example.test", phone: "1", ffcNumber: "FFC1", ffcExpiry: "2027-01-01", agencyName: "", status: "verified", submittedAt: new Date() });
await seed("practitioners/principal1", { fullName: "Principal", email: "principal1@example.test", phone: "1", ffcNumber: "FFC2", ffcExpiry: "2027-01-01", agencyName: "P", status: "verified", submittedAt: new Date() });
await seed("practitioners/agentB", { fullName: "Agent B", email: "agentb@example.test", phone: "1", ffcNumber: "FFC3", ffcExpiry: "2027-01-01", agencyName: "", status: "pending", submittedAt: new Date() });

await seed("agencies/principal1", { name: "Principal Realty", ppraFirmNumber: "", principalUid: "principal1", createdAt: new Date() });
await seed("agency_members/principal1_member1", { principalUid: "principal1", memberUid: "member1", name: "Member", email: "member1@example.test", joinedAt: new Date() });
await seed("agency_invites/principal1_invitee1@example.test", { principalUid: "principal1", agencyName: "Principal Realty", email: "invitee1@example.test", invitedAt: new Date() });

await seed("listing_stats/pub1_20261119", { listingId: "pub1", ownerId: "seller1", date: "2026-11-19", views: 3 });
await seed("listing_stats/memberPub_20261119", { listingId: "memberPub", ownerId: "member1", date: "2026-11-19", views: 5 });
await seed("audit_logs/log1", { actorId: "agentA", actorEmail: "agenta@example.test", action: "approve", resource: "pub1", details: "", createdAt: new Date() });

for (const c of ["saved_searches", "email_prefs", "sales", "mail_log", "platform_config", "email_verification"]) {
  await seed(`${c}/x1`, { ownerId: "buyer1", uid: "buyer1", note: "server only" });
}

// ================================================================= listings

await check("anyone reads a published listing", true, () => getDoc(doc(stranger, "properties/pub1")));
await check("signed-out visitor reads a draft", false, () => getDoc(doc(stranger, "properties/draft1")));
await check("another seller reads someone's draft", false, () => getDoc(doc(seller2, "properties/draft1")));
await check("owner reads their own draft", true, () => getDoc(doc(seller, "properties/draft1")));
await check("agent reads someone else's submitted listing", false, () => getDoc(doc(agent, "properties/sub1")));
await check("moderator reads a submitted listing", true, () => getDoc(doc(moderator, "properties/sub1")));
await check("admin reads a submitted listing", true, () => getDoc(doc(admin, "properties/sub1")));
await check("moderator lists the review queue", true, () => getDocs(query(collection(moderator, "properties"), where("status", "==", "Submitted"))));
await check("agent lists the review queue", false, () => getDocs(query(collection(agent, "properties"), where("status", "==", "Submitted"))));
await check("made-up role reads a draft", false, () => getDoc(doc(fakeRole, "properties/draft1")));
await check("catalogue query on Published", true, () => getDocs(query(collection(stranger, "properties"), where("status", "==", "Published"))));
await check("signed-out query over every listing", false, () => getDocs(collection(stranger, "properties")));

await check("seller files a new draft", true, () => setDoc(doc(devSeller, "properties/new1"), { ownerId: "seller1", status: "Draft", title: "New" }));
await check("seller files a new listing straight into review (only the server sends it)", false, () => setDoc(doc(devSeller, "properties/new1b"), { ownerId: "seller1", status: "Submitted", title: "New" }));
await check("seller publishes their own listing directly", false, () => setDoc(doc(devSeller, "properties/new2"), { ownerId: "seller1", status: "Published", title: "Sneaky" }));
await check("seller files a listing under someone else", false, () => setDoc(doc(devSeller, "properties/new3"), { ownerId: "seller2", status: "Draft" }));
// ---- item 1.5: no owner e-mail address on a listing
// Filed before item 1.5, so it still carries the owner's e-mail address.
await seed("properties/oldWithEmail", { ownerId: "seller1", status: "Draft", title: "Old listing", ownerEmail: "seller1@example.test" });
await check("seller files a listing carrying their e-mail address", false, () => setDoc(doc(devSeller, "properties/newEmail"), { ownerId: "seller1", status: "Draft", title: "New", ownerEmail: "seller1@example.test" }));
await check("seller edits an old listing without touching its address", true, () => updateDoc(doc(seller, "properties/oldWithEmail"), { title: "Old listing, edited" }));
await check("seller changes the address on an old listing", false, () => updateDoc(doc(seller, "properties/oldWithEmail"), { ownerEmail: "someone@example.test" }));
await check("agent adds an address to a listing", false, () => updateDoc(doc(agent, "properties/pub1"), { ownerEmail: "seller1@example.test" }));
await check("seller's edit removes the old address", true, () => updateDoc(doc(seller, "properties/oldWithEmail"), { ownerEmail: deleteField(), title: "Old listing" }));
// Lister console A3: any signed-in account builds drafts; payment is checked when a listing goes live.
await check("an ordinary buyer account starts a draft", true, () => setDoc(doc(buyer, "properties/paywall1"), { ownerId: "buyer1", status: "Draft", agentId: "buyer1" }));
await check("buyer files a new listing straight into review", false, () => setDoc(doc(buyer, "properties/paywall1b"), { ownerId: "buyer1", status: "Submitted", agentId: "buyer1" }));
await check("seller files a new listing straight into review", false, () => setDoc(doc(seller, "properties/paywall2"), { ownerId: "seller1", status: "Submitted", agentId: "seller1" }));
await check("seller files a new listing straight into Approved", false, () => setDoc(doc(seller, "properties/paywall2b"), { ownerId: "seller1", status: "Approved", agentId: "seller1" }));
await check("verified agent starts a draft", true, () => setDoc(doc(agent, "properties/paywall3"), { ownerId: "agentA", status: "Draft" }));
await check("verified agent files a new listing straight into review", false, () => setDoc(doc(agent, "properties/paywall3a"), { ownerId: "agentA", status: "Submitted" }));
await check("verified agent files their listing straight to Published", false, () => setDoc(doc(agent, "properties/paywall3b"), { ownerId: "agentA", status: "Published" }));
await check("agent whose registration is still pending starts a draft (lists privately)", true, () => setDoc(doc(agentB, "properties/paywall3c"), { ownerId: "agentB", status: "Draft" }));
await check("seller (not an agent) starts a draft", true, () => setDoc(doc(seller, "properties/paywall3d"), { ownerId: "seller1", status: "Draft" }));
await check("agent reads their own plan", true, () => getDoc(doc(agent, "agent_plans/agentA")));
await check("agent reads another agent's plan", false, () => getDoc(doc(agent, "agent_plans/agentB")));
await check("agent sets their own plan", false, () => setDoc(doc(agent, "agent_plans/agentA"), { planId: "branch", status: "active" }));
await check("admin reads an agent's plan", true, () => getDoc(doc(admin, "agent_plans/agentA")));
await check("admin starts a draft", true, () => setDoc(doc(admin, "properties/paywall4"), { ownerId: "admin1", status: "Draft" }));
await check("signed-out visitor creates a listing", false, () => setDoc(doc(stranger, "properties/new4"), { ownerId: "x", status: "Submitted" }));
await check("seller publishes their own draft", false, () => updateDoc(doc(seller, "properties/draft1"), { status: "Published" }));
await check("seller may not pause from the browser", false, () => updateDoc(doc(seller, "properties/pub1"), { status: "Paused" }));
await check("seller may not archive from the browser", false, () => updateDoc(doc(seller, "properties/pub1"), { status: "Archived" }));
await check("seller may not forge pausedBy", false, () => updateDoc(doc(seller, "properties/sellerPaused"), { pausedBy: "owner" }));
await check("seller may not set archivedReason", false, () => updateDoc(doc(seller, "properties/pub1"), { archivedReason: "withdrawn" }));
await check("seller may not set withdrawnAt", false, () => updateDoc(doc(seller, "properties/draft1"), { withdrawnAt: "2026-12-15T10:00:00.000Z" }));
await check("seller edits a paused listing and keeps it paused", false, () => updateDoc(doc(seller, "properties/sellerPaused"), { title: "New" }));
await check("seller sends a paused listing for review from the browser", false, () => updateDoc(doc(seller, "properties/sellerPaused"), { title: "New", status: "Submitted" }));
await check("seller's edit of a paused listing goes back to draft", true, () => updateDoc(doc(seller, "properties/sellerPaused"), { title: "New", status: "Draft" }));
await check("nobody but staff changes an archived listing", false, () => updateDoc(doc(seller, "properties/sellerArchived"), { status: "Submitted" }));
await check("owner edits an archived listing's title", false, () => updateDoc(doc(seller, "properties/sellerArchived"), { title: "Back again" }));
await check("admin may still set any status", true, () => updateDoc(doc(admin, "properties/adminPause"), { status: "Paused" }));
await check("seller hands their listing to another owner", false, () => updateDoc(doc(seller, "properties/draft1"), { ownerId: "seller2" }));
await check("another seller edits someone's listing", false, () => updateDoc(doc(seller2, "properties/draft1"), { title: "Hijacked" }));
await check("another seller deletes someone's listing", false, () => deleteDoc(doc(seller2, "properties/sub1")));
await check("agent publishes someone else's submitted listing", false, () => updateDoc(doc(agent, "properties/sub1"), { status: "Published" }));
await check("moderator publishes from the browser (must use the server)", false, () => updateDoc(doc(moderator, "properties/sub1"), { status: "Published" }));
await check("agent files a new listing straight into Published", false, () => setDoc(doc(devAgent, "properties/agentNew1"), { ownerId: "agentA", status: "Published", title: "Self-published" }));
await check("developer agent files a new listing straight into review", false, () => setDoc(doc(devAgent, "properties/agentNew2"), { ownerId: "agentA", status: "Submitted", title: "For review" }));
await check("made-up role publishes a listing", false, () => updateDoc(doc(fakeRole, "properties/draft1"), { status: "Published" }));
await check("seller marks their own listing as a Dynasty example (example: true)", false, () => updateDoc(doc(seller, "properties/draft1"), { example: true }));
await check("seller points their listing's contact at another agent (agentId)", false, () => updateDoc(doc(seller, "properties/draft1"), { agentId: "agentA" }));
await check("seller writes their own recorded sale onto the listing (sale)", false, () => updateDoc(doc(seller, "properties/draft1"), { sale: { soldOn: "2026-11-01", price: 1 } }));
await check("seller files a new listing as an example", false, () => setDoc(doc(devSeller, "properties/new5"), { ownerId: "seller1", status: "Draft", example: true }));
await check("seller files a new listing with another agent as contact", false, () => setDoc(doc(devSeller, "properties/new6"), { ownerId: "seller1", status: "Draft", agentId: "agentA" }));
await check("seller files a listing with themselves as contact (what the app sends)", true, () => setDoc(doc(devSeller, "properties/new7"), { ownerId: "seller1", status: "Draft", agentId: "seller1" }));
await check("seller edits their listing's title and price", true, () => updateDoc(doc(seller, "properties/draft1"), { title: "Renamed", price: "R 2 000 000" }));
await check("agent marks their own listing as an example", false, () => updateDoc(doc(agent, "properties/agentPub"), { example: true }));
await check("admin marks a listing as an example", true, () => updateDoc(doc(admin, "properties/agentPub"), { example: true }));
await check("admin takes the example mark off again", true, () => updateDoc(doc(admin, "properties/agentPub"), { example: false }));
await check("agent edits another agent's listing (price, title)", false, () => updateDoc(doc(agentB, "properties/agentPub"), { price: "R 1" }));
await check("agent deletes another agent's listing", false, () => deleteDoc(doc(agentB, "properties/memberPub")));
await check("agent edits their own live listing and keeps it live", true, () => updateDoc(doc(agent, "properties/agentPub"), { price: "R 2 000 000" }));
await check("agent may not pause from the browser", false, () => updateDoc(doc(agent, "properties/agentPub"), { status: "Paused" }));
await check("agent puts their paused listing back live from the browser", false, () => updateDoc(doc(agent, "properties/agentPaused"), { status: "Published" }));
await check("agent may not edit a paused listing and keep it paused", false, () => updateDoc(doc(agent, "properties/agentPaused"), { title: "New" }));
await check("agent sends a paused listing for review from the browser", false, () => updateDoc(doc(agent, "properties/agentPaused"), { title: "New", status: "Submitted" }));
await check("agent's edit of a paused listing goes back to draft", true, () => updateDoc(doc(agent, "properties/agentPaused"), { title: "New", status: "Draft" }));
await check("agent may still edit a live listing and keep it live", true, () => updateDoc(doc(agent, "properties/agentPub"), { title: "New" }));
const mandate = { mandateType: "sole", disclosureSignedOn: "2026-12-01", updatedAt: now() };
await check("agent saves the mandate on a paused listing", true, () => updateDoc(doc(agent, "properties/agentPausedMandate"), mandate));
await check("agent saves the mandate on a withdrawn listing", true, () => updateDoc(doc(agent, "properties/agentArchivedMandate"), mandate));
await check("agent's mandate save also changes a paused listing's title", false, () => updateDoc(doc(agent, "properties/agentPausedMandate"), { ...mandate, title: "Sneaky" }));
await check("agent's mandate save also rewrites who paused it", false, () => updateDoc(doc(agent, "properties/agentPausedMandate"), { ...mandate, pausedBy: "owner" }));
await check("another agent saves a mandate on someone's paused listing", false, () => updateDoc(doc(agentB, "properties/agentPausedMandate"), mandate));
await check("verified agent files a listing that says they paused it", false, () => setDoc(doc(agent, "properties/forgedPause"), { ownerId: "agentA", status: "Draft", pausedBy: "owner", pausedFrom: "Published" }));
await check("seller files a listing posing as a copy", false, () => setDoc(doc(devSeller, "properties/forgedCopy"), { ownerId: "seller1", status: "Draft", copiedFrom: "pub1" }));
await check("seller removes a copy's link to its original", false, () => updateDoc(doc(seller, "properties/sellerCopy"), { copiedFrom: deleteField() }));
await check("seller edits a copy's title", true, () => updateDoc(doc(seller, "properties/sellerCopy"), { title: "My copy" }));
await check("agent hands their listing to another owner", false, () => updateDoc(doc(agent, "properties/agentPub"), { ownerId: "agentB" }));
await check("principal reads a member's listing", true, () => getDoc(doc(principal, "properties/memberPub")));
await check("principal edits a member's listing", true, () => updateDoc(doc(principal, "properties/memberPub"), { price: "R 3 000 000" }));
await check("principal deletes a member's listing", false, () => deleteDoc(doc(principal, "properties/memberPub")));
await check("other agent reads a member's paused listing", false, () => getDoc(doc(agentB, "properties/memberPaused")));
await check("principal reads a member's paused listing", true, () => getDoc(doc(principal, "properties/memberPaused")));
await check("moderator edits a listing's price", false, () => updateDoc(doc(moderator, "properties/memberPub"), { price: "R 1" }));
// ---- lister console A3: review and going live only through the server
await check("seller sends a draft for review from the browser", false, () => updateDoc(doc(seller, "properties/draft1"), { status: "Submitted" }));
await check("seller sets their draft to Approved", false, () => updateDoc(doc(seller, "properties/draft1"), { status: "Approved" }));
await check("seller writes waitingFor on their listing", false, () => updateDoc(doc(seller, "properties/draft1"), { waitingFor: "payment" }));
await check("seller writes submittedAt on their listing", false, () => updateDoc(doc(seller, "properties/draft1"), { submittedAt: "2026-12-15T10:00:00.000Z" }));
await check("seller files a new draft carrying waitingFor", false, () => setDoc(doc(devSeller, "properties/newWaiting"), { ownerId: "seller1", status: "Draft", waitingFor: "payment" }));
await check("seller files a new draft carrying submittedAt", false, () => setDoc(doc(devSeller, "properties/newSubmittedAt"), { ownerId: "seller1", status: "Draft", submittedAt: "2026-12-15T10:00:00.000Z" }));
await check("seller moves their live listing back to draft", true, () => updateDoc(doc(seller, "properties/sellerPub2"), { status: "Draft", title: "Redrafted" }));
await check("agent sends their live listing for review from the browser", false, () => updateDoc(doc(agent, "properties/agentPub"), { status: "Submitted" }));
await check("agent clears waitingFor on their approved listing", false, () => updateDoc(doc(agent, "properties/agentApproved"), { waitingFor: deleteField() }));
await check("agent puts their approved listing live from the browser", false, () => updateDoc(doc(agent, "properties/agentApproved"), { status: "Published" }));
await check("agent edits their approved listing and keeps it approved", true, () => updateDoc(doc(agent, "properties/agentApproved"), { title: "Approved, retitled" }));
await check("agent moves a Needs changes listing to draft", true, () => updateDoc(doc(agent, "properties/agentNeedsChanges"), { status: "Draft", title: "Fixed" }));
for (const [c, id] of [["packages", "draft1"], ["invoices", "inv1"], ["counters", "invoices"]]) {
  await check(`owner reads ${c} from the browser (server only)`, false, () => getDoc(doc(seller, `${c}/${id}`)));
  await check(`owner writes ${c} from the browser (server only)`, false, () => setDoc(doc(seller, `${c}/${id}`), { ownerId: "seller1", status: "paid" }));
  await check(`admin reads ${c} from the browser (server only)`, false, () => getDoc(doc(admin, `${c}/${id}`)));
  await check(`admin writes ${c} from the browser (server only)`, false, () => setDoc(doc(admin, `${c}/new1`), { ownerId: "admin1" }));
}
await check("owner lists their packages from the browser (server only)", false, () => getDocs(query(collection(seller, "packages"), where("ownerId", "==", "seller1"))));

await check("anyone reads a physical property", true, () => getDoc(doc(stranger, "physical_properties/phys1")));
await check("another seller edits someone's physical property", false, () => updateDoc(doc(seller2, "physical_properties/phys1"), { bedrooms: 9 }));
await check("an agent edits someone's physical property", false, () => updateDoc(doc(agent, "physical_properties/phys1"), { bedrooms: 9 }));
await check("an agent deletes someone's physical property", false, () => deleteDoc(doc(agent, "physical_properties/phys1")));
await check("owner edits their physical property", true, () => updateDoc(doc(seller, "physical_properties/phys1"), { bedrooms: 4 }));

// ---- item 2.7: the listing's fields in the rules. The browser writes only
// what the wizard writes, each the right type and size; scores, the star
// rating, moderation, cover and sale fields are the server's; photos come
// from the lister's own folder; a sold or let home stays sold or let.
const TOKEN = "0b1c2d3e-aaaa-bbbb-cccc-1234567890ab";
const photoUrl = (uid, id = "p1") => `https://firebasestorage.googleapis.com/v0/b/dynasty-estates.firebasestorage.app/o/listing-photos%2F${uid}%2F${id}.jpg?alt=media&token=${TOKEN}`;
const localPhotoUrl = (uid, id = "p1") => `http://127.0.0.1:9199/v0/b/demo-dynasty-dev.appspot.com/o/listing-photos%2F${uid}%2F${id}.jpg?alt=media&token=${TOKEN}`;
const planUrl = (uid) => `https://firebasestorage.googleapis.com/v0/b/dynasty-estates.firebasestorage.app/o/floor-plans%2F${uid}%2Fplan.pdf?alt=media&token=${TOKEN}`;
// What lib/seller-listings.ts editableListingFields writes on every save.
const wizardFields = (uid) => ({
  title: "Garden house in Brooklyn", slug: "garden-house-in-brooklyn", location: "12 Main Rd, Brooklyn, Pretoria, Gauteng",
  city: "Pretoria", province: "Gauteng", price: "2600000", listingType: "sale", leaseTerm: "", depositRequired: "",
  furnishedStatus: "", monthlyLevy: "1200", ratesAndTaxes: "900", type: "House", beds: 3, baths: 2, parking: null,
  erfSizeSqm: 600, floorSizeSqm: 260, features: ["solar_system", "pool"], description: "A garden house close to the park.",
  image: photoUrl(uid), gallery: [photoUrl(uid), photoUrl(uid, "p2")], floorPlanUrl: planUrl(uid),
  virtualTourUrl: "https://my.matterport.com/show/?m=abc123", onShow: { isoDate: "2026-12-20", time: "10:00", directionsNote: "Gate code at the door" },
  photoChecks: [{ url: photoUrl(uid), width: 1600, height: 1200, sharpness: 0.8 }], category: "House listing", tag: "",
  area: "260 m²", status: "Draft", updatedAt: now(),
});
const wizardCreate = (uid) => ({ propertyId: "physWizard", ownerId: uid, agentId: uid, ...wizardFields(uid), createdAt: now() });
await seed("properties/schemaDraft", { ownerId: "seller1", status: "Draft", title: "Schema draft" });
await seed("properties/memberDraft", { ownerId: "member1", status: "Draft", title: "Member draft", gallery: [photoUrl("member1")] });
// A listing as old ones are stored: many fields the server wrote over time.
await seed("properties/memberHeavy", { ownerId: "member1", agentId: "member1", status: "Needs changes", title: "Older listing", propertyId: "physOld", rating: 4.8, qualityScore: 70, moderationFeedback: "Add a floor plan", submittedAt: "2026-12-01T10:00:00.000Z", copiedFrom: "pub1", example: false, mandateType: "sole", disclosureSignedOn: "2026-11-01", gallery: [photoUrl("member1")], image: photoUrl("member1"), pausedFrom: "Published", archivedReason: "none", slug: "Older_Listing", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: new Date("2026-01-01T00:00:00Z"), legacy1: "a", legacy2: "b", legacy3: "c", legacy4: "d", legacy5: "e", legacy6: "f", legacy7: "g", legacy8: "h" });
await seed("properties/sellerSold", { ownerId: "seller1", status: "Sold", title: "Sold home", sale: { soldOn: "2026-12-01" } });
await seed("properties/agentRented", { ownerId: "agentA", status: "Rented", title: "Let flat" });
await check("seller files a listing as the wizard sends it", true, () => setDoc(doc(devSeller, "properties/wizard1"), wizardCreate("seller1")));
await check("seller saves an edit as the wizard sends it", true, () => updateDoc(doc(seller, "properties/schemaDraft"), { ...wizardFields("seller1"), ownerEmail: deleteField() }));
await check("seller files a listing with photos on the local emulators", true, () => setDoc(doc(devSeller, "properties/wizardLocal"), { ...wizardCreate("seller1"), image: localPhotoUrl("seller1"), gallery: [localPhotoUrl("seller1")] }));
await check("seller files a draft with no photos yet", true, () => setDoc(doc(devSeller, "properties/wizardBare"), { ...wizardCreate("seller1"), image: "", gallery: [], floorPlanUrl: "", virtualTourUrl: "", onShow: null, photoChecks: [] }));
await check("principal adds their own photo to a member's listing", true, () => updateDoc(doc(principal, "properties/memberDraft"), { gallery: [photoUrl("member1"), photoUrl("principal1")] }));
// The costliest save the rules check: every field changed, by an agency
// principal (one more lookup), with a full gallery.
await check("principal saves a full edit of a member's older listing", true, () => updateDoc(doc(principal, "properties/memberHeavy"), { ...wizardFields("member1"), description: "x".repeat(20000), image: photoUrl("principal1", "p0"), gallery: Array.from({ length: 30 }, (_, i) => photoUrl(i % 2 ? "member1" : "principal1", `p${i}`)), floorPlanUrl: planUrl("principal1"), photoChecks: Array.from({ length: 30 }, () => ({ width: 1600, height: 1200 })), features: Array.from({ length: 100 }, (_, i) => `feature_${i}`), ownerEmail: deleteField() }));
await check("seller files a listing with a quality score", false, () => setDoc(doc(devSeller, "properties/forgeScore1"), { ...wizardCreate("seller1"), qualityScore: 100 }));
await check("seller writes a quality score on their draft", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { qualityScore: 100 }));
await check("seller files a listing with a star rating", false, () => setDoc(doc(devSeller, "properties/forgeRating1"), { ...wizardCreate("seller1"), rating: 5 }));
await check("seller raises their listing's star rating", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { rating: 99 }));
await check("seller writes moderation notes on their listing", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { moderationFeedback: "Looks good" }));
await check("seller adds a field the app never writes", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { featured: true }));
await check("seller files a listing with a field the app never writes", false, () => setDoc(doc(devSeller, "properties/forgeField1"), { ...wizardCreate("seller1"), boosted: true }));
await check("seller puts a label on their listing's card", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { tag: "Featured" }));
await check("seller points their listing at another physical record", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { propertyId: "phys1" }));
await check("seller's cover photo is from another website", false, () => setDoc(doc(devSeller, "properties/forgePhoto1"), { ...wizardCreate("seller1"), image: "https://example.com/house.jpg" }));
await check("seller's cover photo is from another account's folder", false, () => setDoc(doc(devSeller, "properties/forgePhoto2"), { ...wizardCreate("seller1"), image: photoUrl("seller2") }));
await check("seller adds another account's photo to the gallery", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { gallery: [photoUrl("seller1"), photoUrl("seller2")] }));
await check("seller adds a photo from another website to the gallery", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { gallery: [photoUrl("seller1"), "https://example.com/a.jpg"] }));
await check("seller's gallery holds more than 30 photos", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { gallery: Array.from({ length: 31 }, (_, i) => photoUrl("seller1", `p${i}`)) }));
await check("seller links another account's floor plan", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { floorPlanUrl: planUrl("seller2") }));
await check("seller's tour link is not a web address", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { virtualTourUrl: "javascript:alert(1)" }));
await check("seller's title is over 200 characters", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { title: "x".repeat(201) }));
await check("seller's description is over 20,000 characters", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { description: "x".repeat(20001) }));
await check("seller back-dates a new listing", false, () => setDoc(doc(devSeller, "properties/forgeDate1"), { ...wizardCreate("seller1"), createdAt: past }));
await check("seller's levy is a number, not text", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { monthlyLevy: 1200 }));
await check("seller's price is not text", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { price: { amount: 1 } }));
await check("seller sets a negative number of bedrooms", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { beds: -1 }));
await check("seller sets the bedrooms as words", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { beds: "three" }));
await check("seller sets a floor size beyond any home", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { floorSizeSqm: 2e9 }));
await check("seller sets an unknown listing type", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { listingType: "auction" }));
await check("seller's web address holds more than letters, digits and dashes", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { slug: "../admin" }));
await check("seller's show day carries an extra field", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { onShow: { isoDate: "2026-12-20", time: "10:00", directionsNote: "", featured: true } }));
await check("seller's features list is not a list of words", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { features: [{ id: "pool" }] }));
await check("seller's photo checks list is longer than the photos allowed", false, () => updateDoc(doc(seller, "properties/schemaDraft"), { photoChecks: Array.from({ length: 31 }, () => ({})) }));
await check("seller moves a sold listing back to draft", false, () => updateDoc(doc(seller, "properties/sellerSold"), { status: "Draft" }));
await check("seller edits a sold listing's price", false, () => updateDoc(doc(seller, "properties/sellerSold"), { price: "1" }));
await check("seller removes the sale from a sold listing", false, () => updateDoc(doc(seller, "properties/sellerSold"), { sale: deleteField(), status: "Draft" }));
await check("agent edits a let listing and keeps it let", false, () => updateDoc(doc(agent, "properties/agentRented"), { title: "Let flat, renamed" }));
await check("agent moves a let listing back to draft", false, () => updateDoc(doc(agent, "properties/agentRented"), { status: "Draft" }));
await check("agent saves the mandate on a let listing", true, () => updateDoc(doc(agent, "properties/agentRented"), mandate));
await check("agent's mandate type is not text", false, () => updateDoc(doc(agent, "properties/agentRented"), { ...mandate, mandateType: 7 }));
await check("admin may still change a sold listing", true, () => updateDoc(doc(admin, "properties/sellerSold"), { status: "Published" }));
// The physical record behind a listing: the same fields the wizard writes.
const physicalRecord = { ownerId: "seller1", erfSizeSqm: 600, floorSizeSqm: 260, bedrooms: 3, bathrooms: 2, parkingSpaces: null, propertyType: "House", location: "12 Main Rd, Brooklyn, Pretoria, Gauteng", city: "Pretoria", province: "Gauteng", createdAt: now() };
await check("owner files a property record as the wizard does", true, () => setDoc(doc(devSeller, "physical_properties/physWizard"), physicalRecord));
await check("owner files a property record with a field the app never writes", false, () => setDoc(doc(devSeller, "physical_properties/physForged"), { ...physicalRecord, verified: true }));
await check("owner sets 500 bedrooms on a property record", false, () => updateDoc(doc(seller, "physical_properties/phys1"), { bedrooms: 500 }));
await check("owner's property record location is over 300 characters", false, () => updateDoc(doc(seller, "physical_properties/phys1"), { location: "x".repeat(301) }));
await check("owner adds a field the app never writes to a property record", false, () => updateDoc(doc(seller, "physical_properties/phys1"), { valuation: 1 }));

// ================================================================= accounts

await check("person reads their own account doc", true, () => getDoc(doc(buyer, "users/buyer1")));
await check("person reads someone else's account doc", false, () => getDoc(doc(buyer2, "users/buyer1")));
await check("admin cannot delete an account doc from the app", false, () => deleteDoc(doc(admin, "users/buyer1")));
await check("person reads their own saved homes", true, () => getDocs(collection(buyer, "users/buyer1/savedProperties")));
await check("person reads someone else's saved homes", false, () => getDocs(collection(buyer2, "users/buyer1/savedProperties")));
await check("person saves a home for someone else", false, () => setDoc(doc(buyer2, "users/buyer1/savedProperties/x"), { propertyId: "x" }));
await check("person saves a home for themselves", true, () => setDoc(doc(buyer2, "users/buyer2/savedProperties/pub1"), { propertyId: "pub1" }));

// ================================================================= tenancy applications

await check("applicant files an application with consent", true, () => setDoc(doc(buyer2, "applications/app2"), { applicantId: "buyer2", creditConsent: true, status: "submitted" }));
await check("application without credit consent", false, () => setDoc(doc(buyer2, "applications/app3"), { applicantId: "buyer2", creditConsent: false, status: "submitted" }));
await check("applicant files as already approved", false, () => setDoc(doc(buyer2, "applications/app4"), { applicantId: "buyer2", creditConsent: true, status: "approved" }));
await check("application filed in someone else's name", false, () => setDoc(doc(buyer2, "applications/app5"), { applicantId: "buyer1", creditConsent: true, status: "submitted" }));
await check("applicant reads their own application", true, () => getDoc(doc(buyer, "applications/app1")));
await check("another buyer reads the application (ID data)", false, () => getDoc(doc(buyer2, "applications/app1")));
await check("seller of a different home reads the application", false, () => getDoc(doc(seller2, "applications/app1")));
await check("applicant files naming the listing's owner", true, () => setDoc(doc(buyer2, "applications/app6"), { applicantId: "buyer2", propertyId: "pub1", ownerId: "seller1", creditConsent: true, status: "submitted" }));
await check("applicant files naming someone else as the owner", false, () => setDoc(doc(buyer2, "applications/app7"), { applicantId: "buyer2", propertyId: "pub1", ownerId: "seller2", creditConsent: true, status: "submitted" }));
await check("listing owner reads an application on their home", true, () => getDoc(doc(seller, "applications/app1")));
await check("listing owner lists the applications on their homes", true, () => getDocs(query(collection(seller, "applications"), where("ownerId", "==", "seller1"))));
await check("another seller lists someone else's applications", false, () => getDocs(query(collection(seller2, "applications"), where("ownerId", "==", "seller1"))));
await check("agency principal reads a member's application", true, () => getDoc(doc(principal, "applications/appMember")));
await check("other agent reads a member's application", false, () => getDoc(doc(agentB, "applications/appMember")));
await check("listing owner moves an application to checking", true, () => updateDoc(doc(seller, "applications/app1"), { status: "vetting", updatedAt: now() }));
await check("listing owner edits the applicant's ID number", false, () => updateDoc(doc(seller, "applications/app1"), { idNumber: "changed", updatedAt: now() }));
await check("listing owner sets a status that doesn't exist", false, () => updateDoc(doc(seller, "applications/app1"), { status: "shortlisted", updatedAt: now() }));
await check("listing owner revives a withdrawn application", false, () => updateDoc(doc(seller, "applications/appWithdrawn"), { status: "approved", updatedAt: now() }));
await check("seller of a different home changes the status", false, () => updateDoc(doc(seller2, "applications/app1"), { status: "declined", updatedAt: now() }));
await check("applicant approves their own application", false, () => updateDoc(doc(buyer, "applications/app1"), { status: "approved", updatedAt: now() }));
await check("applicant withdraws their application", true, () => updateDoc(doc(buyer, "applications/app1"), { status: "withdrawn", updatedAt: now() }));
await check("applicant deletes their application", false, () => deleteDoc(doc(buyer, "applications/app1")));
await check("applicant approves their own application", false, () => updateDoc(doc(buyer, "applications/app1"), { status: "approved" }));
await check("admin deletes an application", false, () => deleteDoc(doc(admin, "applications/app1")));
await check("an agent reads a tenant's application (ID data)", false, () => getDoc(doc(agentB, "applications/app1")));
await check("an agent changes an application's status", false, () => updateDoc(doc(agentB, "applications/app1"), { status: "approved" }));
await check("admin reads an application", true, () => getDoc(doc(admin, "applications/app1")));

// ================================================================= enquiries

await check("buyer sends an enquiry with the listing's real owner", true, () => setDoc(doc(buyer2, "inquiries/n1"), { userId: "buyer2", ownerId: "seller1", propertyId: "pub1", status: "new" }));
await check("buyer drops an enquiry into another owner's inbox", false, () => setDoc(doc(buyer2, "inquiries/n2"), { userId: "buyer2", ownerId: "agentB", propertyId: "pub1", status: "new" }));
await check("enquiry sent in someone else's name", false, () => setDoc(doc(buyer2, "inquiries/n3"), { userId: "buyer1", ownerId: "seller1", propertyId: "pub1", status: "new" }));
await check("signed-out visitor sends an enquiry", false, () => setDoc(doc(stranger, "inquiries/n4"), { userId: "x", propertyId: "pub1", status: "new" }));
await check("buyer files an enquiry already marked won", false, () => setDoc(doc(buyer2, "inquiries/n5"), { userId: "buyer2", ownerId: "seller1", propertyId: "pub1", status: "won" }));
await check("buyer files an enquiry assigned to an agent", false, () => setDoc(doc(buyer2, "inquiries/n6"), { userId: "buyer2", ownerId: "seller1", propertyId: "pub1", status: "new", assignedTo: "agentB" }));
await check("buyer files an enquiry with a first reply", false, () => setDoc(doc(buyer2, "inquiries/n7"), { userId: "buyer2", ownerId: "seller1", propertyId: "pub1", status: "new", firstRespondedAt: now() }));
await check("enquiry exactly as the app sends it", true, () => addDoc(collection(buyer2, "inquiries"), { userId: "buyer2", userEmail: "buyer2@example.test", propertyId: "pub1", propertyTitle: "Published home", ownerId: "seller1", contactName: "B", contactPhone: "", kind: "viewing", notes: "", status: "new", createdAt: now() }));
// ---- item 2.8: enquiries carry only what the form sends, within limits
const enqBase = { userId: "buyer2", userEmail: "buyer2@example.test", propertyId: "pub1", propertyTitle: "Published home", ownerId: "seller1", contactName: "B", contactPhone: "082", kind: "viewing", notes: "Hi", status: "new" };
await check("enquiry with a field the form never sends", false, () => addDoc(collection(buyer2, "inquiries"), { ...enqBase, priority: "urgent" }));
await check("enquiry of a kind the form never sends", false, () => addDoc(collection(buyer2, "inquiries"), { ...enqBase, kind: "newsletter" }));
await check("enquiry message of exactly 2,000 characters", true, () => addDoc(collection(buyer2, "inquiries"), { ...enqBase, notes: "x".repeat(2000) }));
await check("enquiry message over 2,000 characters", false, () => addDoc(collection(buyer2, "inquiries"), { ...enqBase, notes: "x".repeat(2001) }));
await check("enquiry contact name over 120 characters", false, () => addDoc(collection(buyer2, "inquiries"), { ...enqBase, contactName: "x".repeat(121) }));
await check("enquiry contact phone over 32 characters", false, () => addDoc(collection(buyer2, "inquiries"), { ...enqBase, contactPhone: "0".repeat(33) }));
await check("enquiry from the agent directory (no listing owner, no e-mail on a phone account)", true, () => addDoc(collection(buyer2, "inquiries"), { userId: "buyer2", userEmail: null, propertyId: "agent:agentA", propertyTitle: "Message for Agent A (Agency)", contactName: "", contactPhone: "", kind: "message", notes: "Hello", status: "new", createdAt: now() }));

await check("sender reads their own enquiry", true, () => getDoc(doc(buyer, "inquiries/sellerNew")));
await check("listing owner reads the enquiry", true, () => getDoc(doc(seller, "inquiries/sellerNew")));
await check("another seller reads the enquiry", false, () => getDoc(doc(seller2, "inquiries/sellerNew")));
await check("an unrelated agent reads the enquiry", false, () => getDoc(doc(agentB, "inquiries/agentNew")));
await check("admin reads any enquiry", true, () => getDoc(doc(admin, "inquiries/agentNew")));
await check("agent lists only their own enquiries", true, () => getDocs(query(collection(agent, "inquiries"), where("ownerId", "==", "agentA"))));
await check("agent lists everyone's enquiries", false, () => getDocs(collection(agent, "inquiries")));

await check("private seller: new -> contacted with first reply", true, () => updateDoc(doc(seller, "inquiries/sellerNew"), { status: "contacted", updatedAt: now(), firstRespondedAt: now() }));
await check("private seller: move to viewing (agents only)", false, () => updateDoc(doc(seller, "inquiries/sellerNew2"), { status: "viewing", updatedAt: now() }));
await check("owner edits the buyer's message", false, () => updateDoc(doc(seller, "inquiries/sellerNew2"), { notes: "changed" }));
await check("agent: new -> contacted -> viewing -> offer -> won", true, async () => {
  await updateDoc(doc(agent, "inquiries/agentNew"), { status: "contacted", updatedAt: now(), firstRespondedAt: now() });
  await updateDoc(doc(agent, "inquiries/agentNew"), { status: "viewing", updatedAt: now() });
  await updateDoc(doc(agent, "inquiries/agentNew"), { status: "offer", updatedAt: now() });
  await updateDoc(doc(agent, "inquiries/agentNew"), { status: "won", updatedAt: now() });
});
await check("agent: unknown stage", false, () => updateDoc(doc(agent, "inquiries/agentNew2"), { status: "archived", updatedAt: now() }));
await check("agent: back-dated updatedAt", false, () => updateDoc(doc(agent, "inquiries/agentNew2"), { status: "contacted", updatedAt: past }));
await check("agent: first reply with a client-chosen time", false, () => updateDoc(doc(agent, "inquiries/agentNew3"), { status: "contacted", updatedAt: now(), firstRespondedAt: past }));
await check("agent: overwrite an existing first reply", false, () => updateDoc(doc(agent, "inquiries/agentReplied"), { status: "viewing", updatedAt: now(), firstRespondedAt: now() }));
await check("agent: another agent's enquiry", false, () => updateDoc(doc(agent, "inquiries/agentBNew"), { status: "contacted" }));
await check("sender deletes their enquiry", false, () => deleteDoc(doc(buyer, "inquiries/sellerNew2")));

// ================================================================= agencies

await check("principal reads a member's enquiry", true, () => getDoc(doc(principal, "inquiries/memberNew")));
await check("principal reads an outsider's enquiry", false, () => getDoc(doc(principal, "inquiries/agentNew2")));
await check("principal assigns a member's enquiry to the member", true, () => updateDoc(doc(principal, "inquiries/memberNew"), { assignedTo: "member1", updatedAt: now() }));
await check("principal assigns an enquiry to a non-member", false, () => updateDoc(doc(principal, "inquiries/memberNew2"), { assignedTo: "agentB", updatedAt: now() }));
await check("principal changes the stage while assigning", false, () => updateDoc(doc(principal, "inquiries/memberNew2"), { assignedTo: "member1", status: "won" }));
await check("assigned agent reads the enquiry", true, () => getDoc(doc(member, "inquiries/memberNew")));
await check("principal reads a member's listing stats", true, () => getDoc(doc(principal, "listing_stats/memberPub_20261119")));
await check("an outsider reads the member's stats", false, () => getDoc(doc(agentB, "listing_stats/memberPub_20261119")));

await check("verified agent registers an agency", true, () => setDoc(doc(agent, "agencies/agentA"), { name: "Agent A Realty", ppraFirmNumber: "", principalUid: "agentA", createdAt: now() }));
await check("unverified agent registers an agency", false, () => setDoc(doc(agentB, "agencies/agentB"), { name: "B Realty", ppraFirmNumber: "", principalUid: "agentB", createdAt: now() }));
await check("seller registers an agency", false, () => setDoc(doc(seller, "agencies/seller1"), { name: "S Realty", ppraFirmNumber: "", principalUid: "seller1", createdAt: now() }));
await check("agent registers an agency under another uid", false, () => setDoc(doc(agent, "agencies/agentB"), { name: "X", ppraFirmNumber: "", principalUid: "agentB", createdAt: now() }));
await check("member reads their agency", true, () => getDoc(doc(member, "agencies/principal1")));
await check("outsider reads the agency", false, () => getDoc(doc(agentB, "agencies/principal1")));

await check("principal invites an agent", true, () => setDoc(doc(principal, "agency_invites/principal1_new@example.test"), { principalUid: "principal1", agencyName: "Principal Realty", email: "new@example.test", invitedAt: now() }));
await check("non-principal sends an agency invite", false, () => setDoc(doc(agentB, "agency_invites/agentB_new@example.test"), { principalUid: "agentB", agencyName: "B", email: "new@example.test", invitedAt: now() }));
await check("invited agent reads their invite", true, () => getDoc(doc(invitee, "agency_invites/principal1_invitee1@example.test")));
await check("someone else reads the invite", false, () => getDoc(doc(agentB, "agency_invites/principal1_invitee1@example.test")));
await check("agent joins without an invite", false, () => setDoc(doc(agentB, "agency_members/principal1_agentB"), { principalUid: "principal1", memberUid: "agentB", name: "B", email: "agentb@example.test", joinedAt: now() }));
await check("invited agent joins", true, () => setDoc(doc(invitee, "agency_members/principal1_invitee1"), { principalUid: "principal1", memberUid: "invitee1", name: "Invitee", email: "invitee1@example.test", joinedAt: now() }));
await check("agent adds someone else as a member", false, () => setDoc(doc(agentB, "agency_members/principal1_member9"), { principalUid: "principal1", memberUid: "member9", name: "M9", email: "agentb@example.test", joinedAt: now() }));

// ================================================================= practitioners (FFC)

await check("agent files their own FFC application as pending", true, () => setDoc(doc(seller2, "practitioners/seller2"), { fullName: "Seller Two", email: "seller2@example.test", phone: "1", ffcNumber: "FFC9", ffcExpiry: "2027-06-30", agencyName: "", status: "pending", submittedAt: now() }));
await check("applicant marks themselves verified", false, () => setDoc(doc(buyer2, "practitioners/buyer2"), { fullName: "Buyer Two", email: "buyer2@example.test", phone: "1", ffcNumber: "FFC8", ffcExpiry: "2027-06-30", agencyName: "", status: "verified", submittedAt: now() }));
await check("verified practitioner edits to stay verified", false, () => updateDoc(doc(agent, "practitioners/agentA"), { ffcNumber: "FFC1-NEW", status: "verified", submittedAt: now() }));
await check("someone reads another practitioner's FFC record", false, () => getDoc(doc(agentB, "practitioners/agentA")));
await check("admin reads a practitioner record", true, () => getDoc(doc(admin, "practitioners/agentA")));

// ================================================================= agent's public phone (tracker 2.2)
// The number buyers may call or WhatsApp, and whether the agent shows it. Only
// the server writes it (PUT /api/account/phone checks the number and that the
// agent is verified); the agent and admins may read it. Buyers see it only
// through the server, and only when it is turned on.

await seed("agent_contact/agentA", { phone: "+27821234567", showPhone: true, updatedAt: new Date() });
await check("agent reads their own phone setting", true, () => getDoc(doc(agent, "agent_contact/agentA")));
await check("admin reads an agent's phone setting", true, () => getDoc(doc(admin, "agent_contact/agentA")));
await check("another agent reads someone's phone setting", false, () => getDoc(doc(agentB, "agent_contact/agentA")));
await check("buyer reads an agent's phone setting", false, () => getDoc(doc(buyer, "agent_contact/agentA")));
await check("signed-out visitor reads an agent's phone setting", false, () => getDoc(doc(stranger, "agent_contact/agentA")));
await check("buyer lists every agent's phone setting", false, () => getDocs(collection(buyer, "agent_contact")));
await check("agent turns their phone on from the browser (server only)", false, () => setDoc(doc(agent, "agent_contact/agentA"), { phone: "+27821234567", showPhone: true, updatedAt: now() }));
await check("agent turns their phone off from the browser (server only)", false, () => updateDoc(doc(agent, "agent_contact/agentA"), { showPhone: false, updatedAt: now() }));
await check("unverified agent shows a phone from the browser", false, () => setDoc(doc(agentB, "agent_contact/agentB"), { phone: "+27821234567", showPhone: true, updatedAt: now() }));
await check("someone sets another agent's phone", false, () => setDoc(doc(agentB, "agent_contact/agentA"), { phone: "+27831234567", showPhone: true, updatedAt: now() }));
await check("admin client writes an agent's phone (server only)", false, () => setDoc(doc(admin, "agent_contact/agentA"), { phone: "+27831234567", showPhone: true, updatedAt: now() }));
await check("agent deletes their phone setting from the browser", false, () => deleteDoc(doc(agent, "agent_contact/agentA")));

// ================================================================= photos, collections, support, stats, audit

await check("owner files a fingerprint with their new listing (batch)", true, async () => {
  const b = writeBatch(devSeller);
  b.set(doc(devSeller, "properties/withPhoto"), { ownerId: "seller1", status: "Draft", title: "With photo" });
  b.set(doc(devSeller, "photo_fingerprints/fp2"), { hash: "fedcba9876543210", bands: ["a", "b", "c", "d"], ownerId: "seller1", listingId: "withPhoto", createdAt: now() });
  await b.commit();
});
await check("new listing as the app writes it: physical record + listing + fingerprint in one batch", true, async () => {
  const b = writeBatch(devSeller);
  b.set(doc(devSeller, "physical_properties/physNew"), { ownerId: "seller1", bedrooms: 3, bathrooms: 2, createdAt: now() });
  b.set(doc(devSeller, "properties/withPhys"), { propertyId: "physNew", ownerId: "seller1", agentId: "seller1", status: "Draft", title: "Batch", createdAt: now() });
  b.set(doc(devSeller, "photo_fingerprints/fp4"), { hash: "fedcba9876543212", bands: ["a", "b", "c", "d"], ownerId: "seller1", listingId: "withPhys", createdAt: now() });
  await b.commit();
});
await check("a batch whose physical record names someone else writes nothing", false, async () => {
  const b = writeBatch(devSeller);
  b.set(doc(devSeller, "physical_properties/physBad"), { ownerId: "seller2", bedrooms: 3 });
  b.set(doc(devSeller, "properties/withPhysBad"), { propertyId: "physBad", ownerId: "seller1", status: "Draft" });
  await b.commit();
});
await check("…and the listing from that failed batch does not exist", false, () => getDoc(doc(admin, "properties/withPhysBad")).then((s) => { if (!s.exists()) throw Object.assign(new Error("missing"), { code: "permission-denied" }); }));
await check("fingerprint filed against someone else's listing", false, () => setDoc(doc(seller2, "photo_fingerprints/fp3"), { hash: "fedcba9876543211", bands: ["a", "b", "c", "d"], ownerId: "seller2", listingId: "pub1", createdAt: now() }));
await check("fingerprint edited after filing", false, () => updateDoc(doc(seller, "photo_fingerprints/fp1"), { hash: "0000000000000000" }));
await check("an agent deletes someone's photo fingerprint", false, () => deleteDoc(doc(agent, "photo_fingerprints/fp1")));
await check("owner deletes their own photo fingerprint", true, () => deleteDoc(doc(seller, "photo_fingerprints/fp1")));

await check("owner reads their collection", true, () => getDoc(doc(buyer, "collections/col1")));
await check("someone else reads the collection", false, () => getDoc(doc(buyer2, "collections/col1")));
await check("owner hands the collection to someone else", false, () => updateDoc(doc(buyer, "collections/col1"), { ownerId: "buyer2" }));
await check("collection created under someone else", false, () => addDoc(collection(buyer2, "collections"), { ownerId: "buyer1", title: "x" }));

await check("person files a support request", true, () => addDoc(collection(buyer2, "support_requests"), { userId: "buyer2", userEmail: "buyer2@example.test", message: "Hi", status: "new", createdAt: now() }));
await check("support request with extra fields", false, () => addDoc(collection(buyer2, "support_requests"), { userId: "buyer2", userEmail: "b", message: "Hi", status: "new", createdAt: now(), priority: "urgent" }));
await check("someone else reads the support request", false, () => getDoc(doc(buyer2, "support_requests/sr1")));
await check("sender closes their own support request", false, () => updateDoc(doc(buyer, "support_requests/sr1"), { status: "closed" }));
await check("admin updates a support request", true, () => updateDoc(doc(admin, "support_requests/sr1"), { status: "closed" }));

await check("owner reads their listing stats", true, () => getDoc(doc(seller, "listing_stats/pub1_20261119")));
await check("owner inflates their own view count", false, () => updateDoc(doc(seller, "listing_stats/pub1_20261119"), { views: 9999 }));
await check("someone else reads the listing stats", false, () => getDoc(doc(seller2, "listing_stats/pub1_20261119")));

await check("moderator reads the audit trail", true, () => getDoc(doc(moderator, "audit_logs/log1")));
await check("admin reads the audit trail", true, () => getDoc(doc(admin, "audit_logs/log1")));
await check("agent reads the audit trail", false, () => getDoc(doc(agent, "audit_logs/log1")));
await check("admin files an audit entry from the browser (server only)", false, () => addDoc(collection(admin, "audit_logs"), { actorId: "admin1", actorEmail: "admin1@example.test", action: "approve", resource: "sub1", details: "", createdAt: now() }));
await check("agent files an audit entry as themselves", false, () => addDoc(collection(agent, "audit_logs"), { actorId: "agentA", actorEmail: "agenta@example.test", action: "approve", resource: "sub1" }));
await check("audit entry filed in someone else's name", false, () => addDoc(collection(agent, "audit_logs"), { actorId: "agentB", actorEmail: "x", action: "approve", resource: "sub1" }));
await check("audit entry edited", false, () => updateDoc(doc(admin, "audit_logs/log1"), { action: "reject" }));
await check("seller reads the audit trail", false, () => getDoc(doc(seller, "audit_logs/log1")));

// ================================================================= item 2.14: account docs, deletes, the app's list queries
//
// users/{uid}.role and .isVerified are display mirrors of what the server
// decides (the role claim; a verified practitioner). The app falls back to the
// profile's role when a token has no role claim (lib/auth.ts resolveAccount),
// so a person must not be able to write either to something they choose.

const iso = () => new Date().toISOString();
const newbie = as("newbie1", { email: "newbie1@example.test" });
const newbie2 = as("newbie2", { email: "newbie2@example.test" });
const phoneUser = as("phone1", { phone_number: "+27821234567" });
await seed("users/agentA", { uid: "agentA", email: "agenta@example.test", displayName: "Agent A", role: "agent", isVerified: true, createdAt: new Date("2026-11-01T00:00:00Z") });

await check("new account files its profile as a buyer (sign-up)", true, () => setDoc(doc(newbie, "users/newbie1"), { uid: "newbie1", email: "newbie1@example.test", displayName: "New Person", role: "buyer", isVerified: false, createdAt: iso() }, { merge: true }));
await check("new account files its profile as an admin", false, () => setDoc(doc(newbie2, "users/newbie2"), { uid: "newbie2", email: "newbie2@example.test", displayName: "N", role: "admin", isVerified: false, createdAt: iso() }));
await check("new account files its profile as an agent", false, () => setDoc(doc(newbie2, "users/newbie2"), { uid: "newbie2", role: "agent" }));
await check("new account marks itself verified", false, () => setDoc(doc(newbie2, "users/newbie2"), { uid: "newbie2", role: "buyer", isVerified: true }));
await check("profile with a field the app never writes", false, () => setDoc(doc(newbie2, "users/newbie2"), { uid: "newbie2", credits: 1000 }));
await check("profile filed with someone else's e-mail address", false, () => setDoc(doc(newbie2, "users/newbie2"), { uid: "newbie2", email: "admin1@example.test" }));
await check("profile filed under another account's uid", false, () => setDoc(doc(newbie2, "users/newbie2"), { uid: "buyer1" }));
await check("display name over 120 characters", false, () => setDoc(doc(newbie2, "users/newbie2"), { uid: "newbie2", displayName: "x".repeat(121) }));
await check("first sign-in with no profile yet records the time", true, () => setDoc(doc(newbie2, "users/newbie2"), { lastSignInAt: iso() }, { merge: true }));
await check("phone sign-in files its profile", true, () => setDoc(doc(phoneUser, "users/phone1"), { uid: "phone1", phone: "+27821234567", email: null, displayName: "+27821234567", role: "buyer", lastSignInAt: iso(), createdAt: iso(), isVerified: false }, { merge: true }));
await check("phone number over 32 characters", false, () => updateDoc(doc(phoneUser, "users/phone1"), { phone: "+27".padEnd(40, "1") }));

await check("sign-in records the time on an existing profile", true, () => setDoc(doc(buyer, "users/buyer1"), { lastSignInAt: iso() }, { merge: true }));
await check("sign-in on a profile the server wrote (timestamp createdAt)", true, () => setDoc(doc(agent, "users/agentA"), { lastSignInAt: iso() }, { merge: true }));
await check("Google sign-in rewrites the role and verified flag the server set", true, () => setDoc(doc(agent, "users/agentA"), { uid: "agentA", email: "agenta@example.test", displayName: "Agent A", role: "agent", isVerified: true, lastSignInAt: iso() }, { merge: true }));
await check("buyer promotes their own profile to admin", false, () => updateDoc(doc(buyer, "users/buyer1"), { role: "admin" }));
await check("agent changes their own profile role to admin", false, () => updateDoc(doc(agent, "users/agentA"), { role: "admin" }));
await check("buyer marks their own profile verified", false, () => updateDoc(doc(buyer, "users/buyer1"), { isVerified: true }));
await check("buyer adds a field the app never writes", false, () => updateDoc(doc(buyer, "users/buyer1"), { plan: "premium" }));
await check("profile with no role gets the default buyer role at sign-in", true, () => setDoc(doc(buyer, "users/buyer1"), { role: "buyer" }, { merge: true }));
await check("buyer changes their display name", true, () => updateDoc(doc(buyer, "users/buyer1"), { displayName: "Buyer Renamed", updatedAt: iso() }));

// ---- deletes: who may remove what
await seed("properties/draftDel", { ownerId: "seller1", status: "Draft", title: "To delete" });
await seed("properties/adminDel", { ownerId: "seller2", status: "Published", title: "Admin removes" });
await seed("physical_properties/physDel", { ownerId: "seller1", bedrooms: 2 });
await seed("collections/colDel", { ownerId: "buyer1", title: "Old list", propertyIds: [], members: [], votes: {}, comments: [] });
await seed("inquiries/enqDel", enq("seller1", "new"));
await seed("agency_invites/principal1_decline@example.test", { principalUid: "principal1", agencyName: "Principal Realty", email: "decline@example.test", invitedAt: new Date() });
await seed("agency_members/principal1_leaver1", { principalUid: "principal1", memberUid: "leaver1", name: "Leaver", email: "leaver1@example.test", joinedAt: new Date() });
const decliner = as("decliner1", { role: "agent", email: "decline@example.test" });
const leaver = as("leaver1", { role: "agent", email: "leaver1@example.test" });

await check("signed-out visitor deletes a listing", false, () => deleteDoc(doc(stranger, "properties/pub1")));
await check("owner deletes their own draft listing", true, () => deleteDoc(doc(seller, "properties/draftDel")));
await check("admin deletes a listing", true, () => deleteDoc(doc(admin, "properties/adminDel")));
await check("owner deletes their own physical property", true, () => deleteDoc(doc(seller, "physical_properties/physDel")));
await check("someone else deletes a collection", false, () => deleteDoc(doc(buyer2, "collections/colDel")));
await check("owner deletes their own collection", true, () => deleteDoc(doc(buyer, "collections/colDel")));
await check("listing owner deletes an enquiry", false, () => deleteDoc(doc(seller, "inquiries/enqDel")));
await check("admin deletes an enquiry", true, () => deleteDoc(doc(admin, "inquiries/enqDel")));
await check("another agent deletes someone's invitation", false, () => deleteDoc(doc(agentB, "agency_invites/principal1_decline@example.test")));
await check("invited agent declines (deletes) their invitation", true, () => deleteDoc(doc(decliner, "agency_invites/principal1_decline@example.test")));
await check("another agent removes someone from an agency", false, () => deleteDoc(doc(agentB, "agency_members/principal1_leaver1")));
await check("member leaves their agency", true, () => deleteDoc(doc(leaver, "agency_members/principal1_leaver1")));
await check("sender deletes their support request", false, () => deleteDoc(doc(buyer, "support_requests/sr1")));
await check("person removes one of their saved homes", true, () => deleteDoc(doc(buyer, "users/buyer1/savedProperties/pub1")));

// ---- the list queries the app runs, as the role that runs them (and one
// that must not). A list is refused unless the query itself guarantees every
// result is readable, so these catch a rules change that breaks a page.
const ACTIVE = ["Published", "Under offer", "Sold", "Rented"];
await check("catalogue: public statuses (property-data)", true, () => getDocs(query(collection(stranger, "properties"), where("status", "in", ACTIVE))));
await check("seller portal: own listings (seller-listings)", true, () => getDocs(query(collection(seller, "properties"), where("ownerId", "==", "seller1"))));
await check("another seller lists someone's listings, drafts included", false, () => getDocs(query(collection(seller2, "properties"), where("ownerId", "==", "seller1"))));
await check("moderation queue, newest first (moderation)", true, () => getDocs(query(collection(moderator, "properties"), where("status", "==", "Submitted"), orderBy("createdAt", "desc"), limit(50))));
await check("admin overview: active listings (admin-overview)", true, () => getDocs(query(collection(admin, "properties"), where("status", "in", ACTIVE))));
await check("admin overview: recent enquiries (admin-overview)", true, () => getDocs(query(collection(admin, "inquiries"), where("createdAt", ">=", past))));
await check("agent runs the admin's recent-enquiries query", false, () => getDocs(query(collection(agent, "inquiries"), where("createdAt", ">=", past))));
await check("owner's enquiry inbox (seller-inquiries)", true, () => getDocs(query(collection(seller, "inquiries"), where("ownerId", "==", "seller1"))));
await check("enquiries assigned to me (seller-inquiries)", true, () => getDocs(query(collection(member, "inquiries"), where("assignedTo", "==", "member1"))));
await check("my sent enquiries (user-inquiries)", true, () => getDocs(query(collection(buyer, "inquiries"), where("userId", "==", "buyer1"))));
await check("someone else's sent enquiries", false, () => getDocs(query(collection(buyer2, "inquiries"), where("userId", "==", "buyer1"))));
await check("my applications, newest first (tenant-applications)", true, () => getDocs(query(collection(buyer, "applications"), where("applicantId", "==", "buyer1"), orderBy("createdAt", "desc"))));
await check("someone else's applications by applicant", false, () => getDocs(query(collection(buyer2, "applications"), where("applicantId", "==", "buyer1"))));
await check("my collections (collections)", true, () => getDocs(query(collection(buyer, "collections"), where("ownerId", "==", "buyer1"))));
await check("someone else's collections", false, () => getDocs(query(collection(buyer2, "collections"), where("ownerId", "==", "buyer1"))));
await check("my listing stats since a day (listing-stats-client)", true, () => getDocs(query(collection(seller, "listing_stats"), where("ownerId", "==", "seller1"), where("date", ">=", "2026-11-01"))));
await check("one listing's stats (listing-stats-client)", true, () => getDocs(query(collection(seller, "listing_stats"), where("ownerId", "==", "seller1"), where("listingId", "==", "pub1"), where("date", ">=", "2026-11-01"))));
await check("someone else's listing stats", false, () => getDocs(query(collection(seller2, "listing_stats"), where("ownerId", "==", "seller1"))));
await check("a listing's photo fingerprints (seller-listings)", true, () => getDocs(query(collection(seller, "photo_fingerprints"), where("listingId", "==", "pub1"))));
await check("duplicate-photo lookup (photo-intake)", true, () => getDocs(query(collection(seller, "photo_fingerprints"), where("bands", "array-contains-any", ["a", "z"]), limit(50))));
await check("signed-out duplicate-photo lookup", false, () => getDocs(query(collection(stranger, "photo_fingerprints"), where("bands", "array-contains-any", ["a"]))));
await check("principal's members (agency)", true, () => getDocs(query(collection(principal, "agency_members"), where("principalUid", "==", "principal1"))));
await check("my agency memberships (agency)", true, () => getDocs(query(collection(member, "agency_members"), where("memberUid", "==", "member1"))));
await check("another agent lists a principal's members", false, () => getDocs(query(collection(agentB, "agency_members"), where("principalUid", "==", "principal1"))));
await check("principal's sent invitations (agency)", true, () => getDocs(query(collection(principal, "agency_invites"), where("principalUid", "==", "principal1"))));
await check("invitations to my address (agency)", true, () => getDocs(query(collection(invitee, "agency_invites"), where("email", "==", "invitee1@example.test"))));
await check("invitations to someone else's address", false, () => getDocs(query(collection(agentB, "agency_invites"), where("email", "==", "invitee1@example.test"))));
await check("support inbox, newest 50 (support-requests)", true, () => getDocs(query(collection(admin, "support_requests"), orderBy("createdAt", "desc"), limit(50))));
await check("non-admin runs the support inbox query", false, () => getDocs(query(collection(buyer, "support_requests"), orderBy("createdAt", "desc"), limit(50))));
await check("audit trail, newest first (moderation)", true, () => getDocs(query(collection(moderator, "audit_logs"), orderBy("createdAt", "desc"), limit(20))));
await check("agent runs the audit trail query", false, () => getDocs(query(collection(agent, "audit_logs"), orderBy("createdAt", "desc"), limit(20))));

// ================================================================= server-only collections

for (const c of ["saved_searches", "email_prefs", "sales", "mail_log", "platform_config", "email_verification"]) {
  await check(`client reads ${c} (server only)`, false, () => getDoc(doc(buyer, `${c}/x1`)));
  await check(`admin client writes ${c} (server only)`, false, () => setDoc(doc(admin, `${c}/y1`), { uid: "admin1" }));
}

// ---------------------------------------------------------------- report

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.label}${r.note ? `  — ${r.note}` : ""}`);
if (gaps.length) {
  console.log(`\nKnown gaps (allowed today, should be refused) — ${gaps.length}:`);
  for (const g of gaps) console.log(`GAP   ${g}`);
}
console.log(`\n${results.length - failed.length}/${results.length} passed${gaps.length ? `, ${gaps.length} known gap(s)` : ""}.`);
const strict = process.env.RULES_STRICT === "1";
process.exit(failed.length > 0 || (strict && gaps.length > 0) ? 1 : 0);
