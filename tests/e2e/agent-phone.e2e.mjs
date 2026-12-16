// End-to-end check of an agent's public phone (tracker 2.2, "Call and WhatsApp
// for agents") against the Auth and Firestore emulators. A verified agent sets
// a number and turns it on or off through /api/account/phone; only then does it
// reach their listings (Call, and WhatsApp for a mobile) and their page in the
// agent directory. The certificate record's phone never does. A tap still
// counts as a "contact" on the listing. Nothing touches the live project.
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
const { GET, PUT } = await import("../../src/app/api/account/phone/route.ts");
const { POST: track } = await import("../../src/app/api/track/route.ts");
const { listerOf } = await import("../../src/lib/server/listing-lister.ts");
const { shownPhoneFor } = await import("../../src/lib/server/agent-phone.ts");
const { exportAccountData } = await import("../../src/lib/server/data-export.ts");
const { getListingContact } = await import("../../src/lib/listing-contact.ts");
const { sastDay, statsDocId } = await import("../../src/lib/listing-stats.ts");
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
const headers = (token) => (token ? { Authorization: `Bearer ${token}` } : {});
async function read(token) {
  const res = await GET(new Request("http://localhost/api/account/phone", { headers: headers(token) }));
  return { status: res.status, body: await res.json() };
}
async function save(token, body) {
  const res = await PUT(new Request("http://localhost/api/account/phone", {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...headers(token) },
    body: JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() };
}

const practitioner = (fullName, d = {}) => ({
  fullName, email: "x@example.test", phone: "083 999 0000", ffcNumber: "FFC-123", ffcExpiry: "2099-12-31",
  agencyName: "", status: "verified", ...d,
});
for (const uid of ["agentA", "agentL", "agentP", "agentX", "agentQ", "buyer1"]) {
  await auth.createUser({ uid, email: `${uid.toLowerCase()}@example.test`, password: PW });
}
await auth.createUser({ uid: "devAgent", email: "devagent@example.test", password: PW });
await auth.setCustomUserClaims("devAgent", { role: "agent", developer: true });
await db.doc("practitioners/agentA").set(practitioner("Thandi Mokoena", { agencyName: "Mokoena Homes" }));
await db.doc("practitioners/agentL").set(practitioner("Lindiwe Office", { phone: "" }));
await db.doc("practitioners/agentP").set(practitioner("Pending Agent", { status: "pending" }));
await db.doc("practitioners/agentX").set(practitioner("Expired Agent", { ffcExpiry: "2020-01-31" }));
await db.doc("practitioners/agentQ").set(practitioner("Quiet Agent"));
await db.doc("practitioners/devAgent").set(practitioner("TEST Desktop Agent"));
const home = { id: "A1", slug: "a1-home", title: "Family home in Waterkloof", price: "R 4 850 000", suburb: "Waterkloof" };
await db.doc("properties/A1").set({ ...home, ownerId: "agentA", status: "Published", city: "Pretoria", listingType: "sale" });

// --- Signed in, and only your own setting.
assert.equal((await read("")).status, 401, "sign in first");
assert.equal((await save("", { phone: "082 123 4567", showPhone: true })).status, 401);

const thandi = await signIn("agenta@example.test");
let r = await read(thandi);
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.phone, "", "nothing set yet");
assert.equal(r.body.showPhone, false);
assert.equal(r.body.visible, false);
assert.equal(r.body.certificatePhone, "083 999 0000", "offered to the agent to fill in; never shown to buyers on its own");
assert.equal(await shownPhoneFor("agentA"), null);
assert.equal((await listerOf("agentQ")).phone, null, "a verified agent who hasn't turned it on: enquiries only");
assert.equal(getListingContact(home, null), null, "no number, no Call or WhatsApp");

// --- The number is checked.
r = await save(thandi, { phone: "12345", showPhone: true });
assert.equal(r.status, 400);
assert.match(r.body.error, /South African mobile or landline/);
assert.equal((await save(thandi, { phone: "0800 123 456", showPhone: true })).status, 400, "toll-free");
assert.equal((await save(thandi, { phone: "", showPhone: true })).status, 400, "showing needs a number");
assert.equal((await save(thandi, { phone: "082 123 4567", showPhone: "yes" })).status, 400);
assert.equal((await db.doc("agent_contact/agentA").get()).exists, false, "nothing saved by a refused request");

// --- Turned on: stored in one form, and shown on the listing and the agent's page.
r = await save(thandi, { phone: " +27 (0)82 123 4567 ", showPhone: true });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.phone, "082 123 4567");
assert.equal(r.body.showPhone, true);
assert.equal(r.body.visible, true);
assert.equal(r.body.whatsapp, true, "a mobile number gets WhatsApp too");
const stored = (await db.doc("agent_contact/agentA").get()).data();
assert.equal(stored.phone, "+27821234567");
assert.equal(stored.showPhone, true);
assert.ok(stored.updatedAt?.toDate, "server time");
assert.deepEqual(Object.keys(stored).sort(), ["phone", "showPhone", "updatedAt"]);
assert.equal((await db.doc("practitioners/agentA").get()).get("phone"), "083 999 0000", "the certificate record is untouched");

assert.equal(await shownPhoneFor("agentA"), "+27821234567", "on the agent's page in the directory");
const lister = await listerOf("agentA");
assert.equal(lister.kind, "agent");
assert.equal(lister.phone, "+27821234567", "on the listing");
const contact = getListingContact(home, { name: lister.name, agencyName: lister.agency, phone: lister.phone, isVerified: true });
assert.equal(contact.phoneDisplay, "082 123 4567");
assert.equal(contact.telHref, "tel:+27821234567");
assert.ok(contact.whatsappHref.startsWith("https://wa.me/27821234567?text="), contact.whatsappHref);
assert.match(decodeURIComponent(contact.whatsappHref), /Hi Thandi, I'm interested in Family home in Waterkloof \(R 4 850 000, Waterkloof\)/);
assert.ok(!JSON.stringify(lister).includes("0839990000") && !JSON.stringify(lister).includes("083 999 0000"), "never the certificate's number");

// --- A tap on Call or WhatsApp counts as a contact on the listing.
const tap = await track(new Request("http://localhost/api/track", {
  method: "POST",
  headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36", "X-Forwarded-For": "10.0.0.9" },
  body: JSON.stringify({ listingId: "A1", event: "contact" }),
}));
assert.equal(tap.status, 200);
const day = (await db.doc(`listing_stats/${statsDocId("A1", sastDay())}`).get()).data();
assert.equal(day.contactClicks, 1);
assert.equal(day.ownerId, "agentA");

// --- Turned off: gone from both, the number kept for next time.
r = await save(thandi, { phone: "082 123 4567", showPhone: false });
assert.equal(r.status, 200);
assert.equal(r.body.visible, false);
assert.equal(await shownPhoneFor("agentA"), null);
assert.equal((await db.doc("agent_contact/agentA").get()).get("phone"), "+27821234567", "kept, not shown");
assert.equal((await read(thandi)).body.phone, "082 123 4567");

// --- The agent's own data export (POPIA) includes it.
const exported = await exportAccountData("agentA");
assert.equal(exported.phoneForBuyers?.phone, "+27821234567");
assert.equal(exported.phoneForBuyers?.showPhone, false);

// --- A landline: Call only.
const lindiwe = await signIn("agentl@example.test");
assert.equal((await read(lindiwe)).body.certificatePhone, "", "no certificate number to offer");
r = await save(lindiwe, { phone: "012 345 6789", showPhone: true });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.whatsapp, false);
const office = await listerOf("agentL");
assert.equal(office.phone, "+27123456789");
const officeContact = getListingContact(home, { name: office.name, agencyName: office.agency, phone: office.phone, isVerified: true });
assert.equal(officeContact.telHref, "tel:+27123456789");
assert.equal(officeContact.whatsappHref, null, "no WhatsApp for a landline");

// --- Only a verified agent may show a number; anyone may turn theirs off.
const pending = await signIn("agentp@example.test");
r = await save(pending, { phone: "082 555 1234", showPhone: true });
assert.equal(r.status, 403);
assert.match(r.body.error, /verified/);
assert.equal((await save(pending, { phone: "082 555 1234", showPhone: false })).status, 200, "kept for when they're verified");
const buyer = await signIn("buyer1@example.test");
assert.equal((await save(buyer, { phone: "082 555 1234", showPhone: true })).status, 403, "not an agent");

// --- Turned on, but buyers see it only while the agent is in the directory.
const expired = await signIn("agentx@example.test");
r = await save(expired, { phone: "082 555 7777", showPhone: true });
assert.equal(r.status, 200);
assert.equal(r.body.visible, false, "an expired certificate: no profile, no number on listings");
assert.match(r.body.note, /certificate/);
assert.equal((await listerOf("agentX")).phone, null);
const dev = await signIn("devagent@example.test");
r = await save(dev, { phone: "082 555 8888", showPhone: true });
assert.equal(r.status, 200);
assert.equal(r.body.visible, false, "a test account is never shown to buyers");
assert.equal((await listerOf("devAgent")).phone, null);

console.log("agent phone end to end: all assertions passed");
await new Promise((r) => setTimeout(r, 500));
process.exit(0);
