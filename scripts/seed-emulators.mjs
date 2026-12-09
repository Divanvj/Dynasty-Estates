// Seeds the local Firebase emulators with test accounts and listings (tracker
// 2.1). Run by `npm run dev:emulators`; refuses to run anywhere else. Safe to
// run again: every record has a fixed id and is written over.
//
// Every account signs in with the password below. They exist only in the Auth
// emulator on this machine, so the password is not a secret.
//   dev@dynasty.test      developer (console; switch role from the pill)
//   agent@dynasty.test    verified agent with listings, enquiries and stats
//   seller@dynasty.test   private seller: one live listing, one in review, one needing changes
//   buyer@dynasty.test    buyer with saved searches and saved homes
//   buyer2@dynasty.test   another buyer
import assert from "node:assert/strict";

import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { Timestamp, getFirestore } from "firebase-admin/firestore";

export const LOCAL_PASSWORD = "dynasty-local-only";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, "Run through npm run dev:emulators: the emulator hosts are not set.");
const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? "{}");
assert.ok(String(key.project_id ?? "").startsWith("demo-"), "Refusing to seed: not a demo- project.");

initializeApp({ credential: cert({ projectId: key.project_id, clientEmail: key.client_email, privateKey: key.private_key }), projectId: key.project_id });
const auth = getAuth();
const db = getFirestore();

const DAY = 86_400_000;
const now = Date.now();
const ago = (days) => Timestamp.fromMillis(now - days * DAY);
const isoAgo = (days) => new Date(now - days * DAY).toISOString();

// ---- accounts
const accounts = [
  { uid: "dev-local", email: "dev@dynasty.test", displayName: "Local Developer", claims: { role: "developer", developer: true } },
  { uid: "agent-local", email: "agent@dynasty.test", displayName: "Lerato Agent", claims: { role: "agent" } },
  { uid: "seller-local", email: "seller@dynasty.test", displayName: "Sipho Seller", claims: { role: "seller" } },
  { uid: "buyer-local", email: "buyer@dynasty.test", displayName: "Bianca Buyer", claims: { role: "buyer" } },
  { uid: "buyer2-local", email: "buyer2@dynasty.test", displayName: "Ben Buyer", claims: { role: "buyer" } },
];
for (const a of accounts) {
  const fields = { email: a.email, displayName: a.displayName, emailVerified: true };
  // The password only on creation: setting it again would sign everyone out.
  await auth.updateUser(a.uid, fields).catch(() => auth.createUser({ uid: a.uid, ...fields, password: LOCAL_PASSWORD }));
  await auth.setCustomUserClaims(a.uid, a.claims);
  await db.doc(`users/${a.uid}`).set({
    uid: a.uid,
    email: a.email,
    displayName: a.displayName,
    role: a.claims.role,
    isVerified: false,
    createdAt: isoAgo(60),
  });
}
await db.doc("practitioners/agent-local").set({
  fullName: "Lerato Agent",
  email: "agent@dynasty.test",
  phone: "+27 82 000 0001",
  ffcNumber: "FFC-LOCAL-0001",
  ffcExpiry: new Date(now + 200 * DAY).toISOString().slice(0, 10),
  agencyName: "Local Realty",
  status: "verified",
  submittedAt: isoAgo(50),
});
// Five live listings: the Starter plan (5), so the plan notice reads "5 of 5" (full).
await db.doc("agent_plans/agent-local").set({ planId: "starter", status: "active", setAt: isoAgo(45) });

// ---- listings
const LONG =
  "A bright family home on a quiet street, a short walk from schools and shops. The open-plan kitchen leads to a covered patio and a garden with a pool. " +
  "The main bedroom has its own bathroom and a walk-in cupboard; the other two share a full bathroom. Solar panels and a battery keep the lights on.";
function listing(id, ownerId, fields) {
  return [
    id,
    {
      slug: id,
      ownerId,
      status: "Published",
      listingType: "sale",
      type: "House",
      category: "Residential",
      location: "Waterkloof, Pretoria, Gauteng",
      suburb: "Waterkloof",
      city: "Pretoria",
      province: "Gauteng",
      beds: 3,
      baths: 2,
      parking: 2,
      floorSizeSqm: 240,
      erfSizeSqm: 900,
      description: LONG,
      features: ["Pool", "Garden", "Solar power"],
      image: "",
      gallery: [],
      createdAt: ago(40),
      updatedAt: ago(10),
      publishedAt: ago(38),
      ...fields,
    },
  ];
}
const listings = [
  listing("local-waterkloof-house", "agent-local", { title: "Family home in Waterkloof", price: "R 2 450 000" }),
  listing("local-brooklyn-house", "agent-local", { title: "Garden house in Brooklyn", price: "R 2 600 000", suburb: "Brooklyn", location: "Brooklyn, Pretoria, Gauteng", floorSizeSqm: 260 }),
  listing("local-menlo-house", "agent-local", { title: "Renovated house in Menlo Park", price: "R 2 300 000", suburb: "Menlo Park", location: "Menlo Park, Pretoria, Gauteng", floorSizeSqm: 220 }),
  listing("local-lynnwood-house", "agent-local", { title: "Lynnwood house with a flat", price: "R 2 750 000", suburb: "Lynnwood", location: "Lynnwood, Pretoria, Gauteng", beds: 4 }),
  listing("local-hatfield-flat", "agent-local", { title: "Two-bed flat near the university", price: "R 9 500", listingType: "rent", type: "Apartment", beds: 2, baths: 1, parking: 1, suburb: "Hatfield", location: "Hatfield, Pretoria, Gauteng", floorSizeSqm: 80, erfSizeSqm: null }),
  listing("local-seaside-house", "seller-local", { title: "Seaside house in Muizenberg", price: "R 3 100 000", suburb: "Muizenberg", city: "Cape Town", province: "Western Cape", location: "Muizenberg, Cape Town, Western Cape", description: "Close to the beach." }),
  listing("local-review-house", "seller-local", { title: "Townhouse waiting for review", price: "R 1 450 000", type: "Townhouse", status: "Submitted", publishedAt: null, suburb: "Rondebosch", city: "Cape Town", province: "Western Cape", location: "Rondebosch, Cape Town, Western Cape" }),
  listing("local-changes-house", "seller-local", { title: "Cottage needing changes", price: "R 1 150 000", status: "Needs changes", publishedAt: null, moderationFeedback: "Please add at least three photos and the monthly rates.", suburb: "Observatory", city: "Cape Town", province: "Western Cape", location: "Observatory, Cape Town, Western Cape" }),
];
for (const [id, data] of listings) {
  if (data.publishedAt === null) delete data.publishedAt;
  if (data.erfSizeSqm === null) delete data.erfSizeSqm;
  await db.doc(`properties/${id}`).set(data);
}

// ---- buyer interest: saved searches (alerts on/off) and saved homes
const searches = [
  ["local-s1", "buyer-local", "intent=buy&city=Pretoria&maxPrice=2500000", true, "Houses in Pretoria under R2.5m"],
  ["local-s2", "buyer2-local", "intent=buy&city=Pretoria&maxPrice=2400000", true, "Pretoria under R2.4m"],
  ["local-s3", "buyer2-local", "intent=buy&type=House&beds=3%2B", false, "3+ bed houses"],
  ["local-s4", "buyer-local", "intent=rent&city=Pretoria", true, "Rentals in Pretoria"],
];
for (const [id, userId, query, alerts, label] of searches) {
  await db.doc(`saved_searches/${id}`).set({ userId, query, alerts, label, createdAt: isoAgo(20), lastCheckedAt: isoAgo(1), lastAlertAt: null });
}
for (const [uid, listingId] of [
  ["buyer-local", "local-waterkloof-house"],
  ["buyer2-local", "local-waterkloof-house"],
  ["buyer-local", "local-seaside-house"],
]) {
  await db.doc(`users/${uid}/savedProperties/${listingId}`).set({ propertyId: listingId, savedAt: ago(5) });
}

// ---- enquiries on the agent's and the seller's homes
const enquiries = [
  ["local-q1", "local-waterkloof-house", "agent-local", "buyer-local", "contacted", 6, 6 - 0.1],
  ["local-q2", "local-waterkloof-house", "agent-local", "buyer2-local", "viewing", 12, 12 - 0.5],
  ["local-q3", "local-waterkloof-house", "agent-local", "buyer-local", "new", 3, null],
  ["local-q4", "local-brooklyn-house", "agent-local", "buyer2-local", "offer", 20, 20 - 0.05],
  ["local-q5", "local-seaside-house", "seller-local", "buyer-local", "new", 2, null],
];
for (const [id, propertyId, ownerId, userId, status, daysAgo, repliedDaysAgo] of enquiries) {
  const who = accounts.find((a) => a.uid === userId);
  await db.doc(`inquiries/${id}`).set({
    propertyId,
    propertyTitle: listings.find(([lid]) => lid === propertyId)[1].title,
    ownerId,
    userId,
    userEmail: who.email,
    contactName: who.displayName,
    contactPhone: "+27 82 000 0099",
    kind: "viewing",
    notes: "Is the home still available? We'd like to view it this weekend.",
    status,
    createdAt: ago(daysAgo),
    updatedAt: ago(repliedDaysAgo ?? daysAgo),
    ...(repliedDaysAgo !== null ? { firstRespondedAt: ago(repliedDaysAgo) } : {}),
  });
}

// ---- daily stats for the last 21 days (what /api/track would have counted)
const sastDay = (ms) => new Date(ms + 2 * 3_600_000).toISOString().slice(0, 10);
for (const [id, data] of listings.filter(([, d]) => d.status === "Published")) {
  for (let d = 0; d < 21; d++) {
    const date = sastDay(now - d * DAY);
    const views = Math.max(0, Math.round(14 - d * 0.4 + ((d * 7 + id.length) % 5)));
    await db.doc(`listing_stats/${id}_${date.replace(/-/g, "")}`).set({
      listingId: id,
      ownerId: data.ownerId,
      date,
      views,
      saves: d % 4 === 0 ? 1 : 0,
      contactClicks: d % 3 === 0 ? 1 : 0,
    });
  }
}

console.log(`Seeded the emulators: ${accounts.length} accounts (password ${LOCAL_PASSWORD}), ${listings.length} listings, ${searches.length} saved searches, ${enquiries.length} enquiries.`);
process.exit(0);
