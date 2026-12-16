// End-to-end check of the public agent directory (tracker 2.2) against the Auth
// and Firestore emulators: only verified practitioners with a current
// certificate are listed, nothing private leaves the server, and a message from
// the directory reaches the agent's own enquiries. Nothing touches the live project.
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
const D = await import("../../src/lib/server/agent-directory.ts");
const { agentSlug } = await import("../../src/lib/agent-directory.ts");
const { POST } = await import("../../src/app/api/agents/enquiry/route.ts");
const { listerOf } = await import("../../src/lib/server/listing-lister.ts");
const auth = adminAuth();
const db = adminDb();
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PW = "correct-horse-battery-1";

async function signIn(email) {
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PW, returnSecureToken: true }),
  });
  const body = await res.json();
  assert.ok(body.idToken, `signed in ${email}`);
  return body.idToken;
}
async function send(token, body) {
  const res = await POST(new Request("http://localhost/api/agents/enquiry", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() };
}

const practitioner = (fullName, d = {}) => ({
  fullName, email: "x@example.test", phone: "082 000 0000", ffcNumber: "FFC-123", ffcExpiry: "2099-12-31",
  agencyName: "", status: "verified", ...d,
});
for (const uid of ["agentA", "agentB", "agentC", "agentD", "buyer1"]) {
  await auth.createUser({ uid, email: `${uid.toLowerCase()}@example.test`, password: PW });
}
await db.doc("practitioners/agentA").set(practitioner("Thandi Mokoena", { agencyName: "Mokoena Homes" }));
await db.doc("practitioners/agentB").set(practitioner("Expired Agent", { ffcExpiry: "2020-01-31" }));
await db.doc("practitioners/agentC").set(practitioner("Pending Agent", { status: "pending" }));
await db.doc("practitioners/agentD").set(practitioner("Anna Botha"));
const listing = (id, d) => db.doc(`properties/${id}`).set({ title: `Home ${id}`, listingType: "sale", ...d });
await listing("A1", { ownerId: "agentA", status: "Published", city: "Pretoria" });
await listing("A2", { ownerId: "agentA", status: "Published", city: "Pretoria" });
await listing("A3", { ownerId: "agentA", status: "Published", city: "Cape Town" });
await listing("A4", { ownerId: "agentA", status: "Draft", city: "Durban" });
await listing("B1", { ownerId: "agentB", status: "Published", city: "Pretoria" });
// Dynasty's example homes are not an agent's own, whoever's account holds them.
await listing("A5", { ownerId: "agentA", status: "Published", city: "Durban", example: true });
// A developer account (a builder's test login) with a verified record is test data.
await auth.createUser({ uid: "devAgent", email: "devagent@example.test", password: PW });
await auth.setCustomUserClaims("devAgent", { role: "agent", developer: true });
await db.doc("practitioners/devAgent").set(practitioner("TEST Desktop Agent", { agencyName: "TEST agency (delete me)" }));
await listing("T1", { ownerId: "devAgent", status: "Published", city: "Johannesburg" });

// --- Who is listed, in which order, and what is shown.
const agents = await D.listDirectoryAgents();
assert.deepEqual(agents.map((a) => a.uid), ["agentA", "agentD"], "verified with a current certificate, most live listings first");
const [thandi, anna] = agents;
assert.deepEqual(thandi, {
  uid: "agentA", slug: agentSlug("Thandi Mokoena", "agentA"), name: "Thandi Mokoena", agency: "Mokoena Homes",
  liveListings: 3, areas: ["Pretoria", "Cape Town"],
}, "only the name, agency and live listings: no certificate number, phone or e-mail");
assert.equal(anna.agency, null, "no agency given");
assert.equal(anna.liveListings, 0);

assert.equal((await D.findDirectoryAgent(thandi.slug))?.uid, "agentA");
assert.equal(await D.findDirectoryAgent(agentSlug("Expired Agent", "agentB")), null, "an expired certificate isn't listed");
assert.equal(await D.findDirectoryAgent("sherry-gallagher"), null, "the old sample agents are gone");
assert.equal(await D.findDirectoryAgent(agentSlug("TEST Desktop Agent", "devAgent")), null, "a test account has no public profile");
assert.equal((await listerOf("devAgent")).slug, null, "a test account's listing does not link to a profile");
assert.equal((await listerOf("agentA")).slug, thandi.slug, "a real agent's listing links to their profile");

// --- A message from the directory reaches the agent.
const buyerToken = await signIn("buyer1@example.test");
assert.equal((await send("", { slug: thandi.slug, notes: "Hello" })).status, 401, "sign in first");
assert.equal((await send(buyerToken, { slug: thandi.slug, notes: "   " })).status, 400, "a message is needed");
assert.equal((await send(buyerToken, { slug: thandi.slug, notes: "x".repeat(2001) })).status, 400, "at most 2,000 characters");
assert.equal((await send(buyerToken, { slug: agentSlug("Expired Agent", "agentB"), notes: "Hello" })).status, 404);
const sent = await send(buyerToken, { slug: thandi.slug, notes: "  I'm looking for a home in Pretoria.  " });
assert.equal(sent.status, 200, JSON.stringify(sent.body));
const enquiry = (await db.doc(`inquiries/${sent.body.id}`).get()).data();
assert.equal(enquiry.ownerId, "agentA", "in the agent's own enquiries");
assert.equal(enquiry.userId, "buyer1");
assert.equal(enquiry.userEmail, "buyer1@example.test");
assert.equal(enquiry.propertyId, "agent:agentA");
assert.equal(enquiry.propertyTitle, "Message for Thandi Mokoena (Mokoena Homes)");
assert.equal(enquiry.kind, "message");
assert.equal(enquiry.status, "new");
assert.equal(enquiry.notes, "I'm looking for a home in Pretoria.");
assert.ok(enquiry.createdAt?.toDate, "server time");
assert.ok(enquiry.ownerNotify?.status, "the agent is e-mailed (or the attempt recorded)");
const agentToken = await signIn("agenta@example.test");
assert.equal((await send(agentToken, { slug: thandi.slug, notes: "Hi me" })).status, 400, "not to yourself");

console.log("agents end to end: all assertions passed");
// Exiting the moment the e-mail step returns crashed Node on Windows
// (UV_HANDLE_CLOSING: a connection still closing); a second's pause lets it close.
await new Promise((r) => setTimeout(r, 1000));
process.exit(0);
