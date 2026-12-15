// End-to-end check of GET /api/listings/[id]/insights against the Auth and
// Firestore emulators. Nothing touches the live project.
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
const { GET } = await import("../../src/app/api/listings/[id]/insights/route.ts");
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
const call = (token, id) =>
  GET(new Request(`http://localhost/api/listings/${id}/insights`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }), { params: Promise.resolve({ id }) });

const PW = "correct-horse-battery-1";
for (const uid of ["owner1", "other1"]) await auth.createUser({ uid, email: `${uid}@example.test`, password: PW });
await auth.setCustomUserClaims("owner1", { role: "seller" });

const seed = (p, d) => db.doc(p).set(d);
await seed("properties/L1", { ownerId: "owner1", status: "Published", title: "Family home", location: "Waterkloof, Pretoria, Gauteng", city: "Pretoria", province: "Gauteng", type: "House", listingType: "sale", beds: 3, baths: 2, parking: 2, price: "R 2,000,000", description: "", features: [] });
await seed("properties/L2", { ownerId: "other1", status: "Published", title: "Not theirs", listingType: "sale", price: "R 1,000,000" });
const search = (id, userId, query, alerts) => seed(`saved_searches/${id}`, { userId, query, alerts, label: id });
await search("s1", "buyerA", "intent=buy&city=Pretoria&maxPrice=2100000", true); // matches now
await search("s2", "buyerA", "intent=buy&type=House", false); // same person again
await search("s3", "buyerB", "intent=buy&city=Pretoria&maxPrice=1950000", true); // only at 5% less
await search("s4", "buyerC", "intent=rent&city=Pretoria", true); // rentals: never
await search("s5", "owner1", "intent=buy&city=Pretoria", true); // the owner's own
await search("s6", "buyerD", "intent=buy&city=Durban", true); // wrong city
await search("s7", "buyerE", "intent=buy&beds=3%2B", false); // matches, alerts off
await seed("users/buyerF/savedProperties/L1", { propertyId: "L1" });
await seed("users/buyerA/savedProperties/L1", { propertyId: "L1" });
await seed("users/owner1/savedProperties/L1", { propertyId: "L1" });
await seed("users/buyerF/savedProperties/L2", { propertyId: "L2" });

// --- Refusals.
assert.equal((await call(null, "L1")).status, 401);
const otherToken = await signIn("other1@example.test", PW);
assert.equal((await call(otherToken, "L1")).status, 403, "someone else's listing");
assert.equal((await call(otherToken, "nope")).status, 404);
assert.equal((await call(otherToken, "bad/id")).status, 404);

// --- The owner's counts.
const res = await call(await signIn("owner1@example.test", PW), "L1");
assert.equal(res.status, 200);
const { demand } = await res.json();
assert.deepEqual(demand, {
  searchers: 2, // buyerA (twice) and buyerE
  savers: 2, // buyerF and buyerA
  priceCutAudience: 3, // savers F, A plus alerting at the cut: A (already), B
  newSearchersAtCut: 1, // buyerB
  cutPercent: 5,
});
assert.doesNotMatch(JSON.stringify(demand), /buyer|owner/, "counts only, never who");

console.log("listing insights end to end: all assertions passed");
process.exit(0);
