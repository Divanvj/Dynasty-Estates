// Copy as new listing (lister console A2): stored file addresses, what a copy
// keeps, the copy's own public address, and which listing an address opens.
// Run: node tests/listing-copy.test.mjs
import assert from "node:assert/strict";

import { COPY_FIELDS, copyFields, copyRefusal, isOwnFile, photosToCopy, physicalRecordOf } from "../src/lib/listing-copy.ts";
import { copySlug, pickBySlug } from "../src/lib/listing-slug.ts";
import { downloadUrlFor, parseDownloadUrl, storagePathFromDownloadUrl } from "../src/lib/storage-urls.ts";

// --- Stored file addresses, live and on the emulators.
const live = "https://firebasestorage.googleapis.com/v0/b/dynasty-estates.firebasestorage.app/o/listing-photos%2Fu1%2Fabc.jpg?alt=media&token=t1";
const local = "http://127.0.0.1:9199/v0/b/demo-dynasty-dev.appspot.com/o/floor-plans%2Fu1%2Fplan.pdf?alt=media&token=t2";
assert.equal(storagePathFromDownloadUrl(live), "listing-photos/u1/abc.jpg");
assert.equal(storagePathFromDownloadUrl(local), "floor-plans/u1/plan.pdf");
assert.equal(storagePathFromDownloadUrl("https://example.com/a.jpg"), "");
assert.equal(storagePathFromDownloadUrl(undefined), "");
assert.equal(storagePathFromDownloadUrl("https://x/o/%E0%A4%A"), "", "a broken address is no path, not a crash");
assert.deepEqual(parseDownloadUrl(live), { origin: "https://firebasestorage.googleapis.com", bucket: "dynasty-estates.firebasestorage.app", path: "listing-photos/u1/abc.jpg" });
assert.deepEqual(parseDownloadUrl(local), { origin: "http://127.0.0.1:9199", bucket: "demo-dynasty-dev.appspot.com", path: "floor-plans/u1/plan.pdf" });
assert.equal(parseDownloadUrl("https://example.com/a.jpg"), null);
assert.equal(parseDownloadUrl(42), null);
// A copy's address is built like the original's, so it works on the emulators too.
const copied = downloadUrlFor(parseDownloadUrl(local), "floor-plans/u1/new.pdf", "tok");
assert.equal(copied, "http://127.0.0.1:9199/v0/b/demo-dynasty-dev.appspot.com/o/floor-plans%2Fu1%2Fnew.pdf?alt=media&token=tok");
assert.equal(storagePathFromDownloadUrl(copied), "floor-plans/u1/new.pdf");

// --- Only the owner's own uploads are copied.
assert.equal(isOwnFile("listing-photos/u1/0b5c-77.jpg", "u1"), true);
assert.equal(isOwnFile("floor-plans/u1/0b5c-77.pdf", "u1"), true);
assert.equal(isOwnFile("listing-photos/u2/0b5c-77.jpg", "u1"), false, "someone else's photo");
assert.equal(isOwnFile("listing-photos/u1/../u2/x.jpg", "u1"), false);
assert.equal(isOwnFile("listing-photos/u1/sub/x.jpg", "u1"), false);
assert.equal(isOwnFile("avatars/u1/x.jpg", "u1"), false);
assert.equal(isOwnFile("listing-photos/u1/x.jpg", ""), false);

// --- What a copy keeps: the wizard's fields, never the listing's history.
const src = {
  title: "Garden cottage", price: "R 1 150 000", features: ["pool"], propertyId: "phys1", agentId: "u1", listingType: "sale",
  status: "Published", ownerId: "u1", sale: { price: 1 }, onShow: { isoDate: "2026-12-20" }, moderationFeedback: "x", moderatedBy: "m",
  publishedAt: "t", pausedBy: "owner", pausedAt: "t", pausedFrom: "Published", archivedReason: "withdrawn", withdrawnAt: "t",
  ownerEmail: "a@b", example: true, slug: "garden-cottage", image: "u", gallery: ["u"], photoChecks: [], floorPlanUrl: "f",
  qualityScore: 40, views: 12, mandateType: "sole", disclosureSignedOn: "2026-01-01", createdAt: "t", updatedAt: "t",
};
assert.deepEqual(copyFields(src), { title: "Garden cottage", price: "R 1 150 000", features: ["pool"], agentId: "u1", listingType: "sale" });
for (const f of ["status", "ownerId", "slug", "image", "gallery", "floorPlanUrl", "photoChecks", "onShow", "sale", "qualityScore", "propertyId", "copiedFrom"]) {
  assert.ok(!COPY_FIELDS.includes(f), `${f} is set by the copy itself or dropped`);
}

// --- Which listings may be copied: not one Dynasty didn't approve.
assert.equal(copyRefusal({ status: "Published" }), null);
assert.equal(copyRefusal({ status: "Paused", pausedBy: "moderator" }), null, "a listing taken out of search may still be copied; moderators see where it came from");
assert.equal(copyRefusal({ status: "Archived", archivedReason: "withdrawn" }), null, "withdrawn: it comes back as a copy");
assert.match(copyRefusal({ status: "Archived", archivedReason: "rejected" }), /wasn't approved/);
assert.match(copyRefusal({ status: "Archived" }), /wasn't approved/, "older archives were all moderators' rejections");

// --- Which photos: in order, no repeats, no more than a listing holds.
assert.deepEqual(photosToCopy({ gallery: ["a", "b", "a", "", 7, "c"], image: "a" }, 30), ["a", "b", "c"]);
assert.deepEqual(photosToCopy({ gallery: [], image: "cover" }, 30), ["cover"], "an older listing with only a cover");
assert.deepEqual(photosToCopy({ image: "" }, 30), []);
assert.equal(photosToCopy({ gallery: Array.from({ length: 1000 }, (_, i) => `p${i % 40}`) }, 30).length, 30, "a padded gallery can't make a thousand copies");

// --- The copy's own physical record, so editing it never rewrites the original's.
assert.deepEqual(physicalRecordOf({ beds: 3, baths: 2, parking: 1, erfSizeSqm: 500, floorSizeSqm: 180, type: "House", location: "Brooklyn", city: "Pretoria", province: "Gauteng" }, "u1"), {
  ownerId: "u1", erfSizeSqm: 500, floorSizeSqm: 180, bedrooms: 3, bathrooms: 2, parkingSpaces: 1, propertyType: "House", location: "Brooklyn", city: "Pretoria", province: "Gauteng",
});
assert.deepEqual(physicalRecordOf({}, "u1"), { ownerId: "u1", erfSizeSqm: 0, floorSizeSqm: 0, bedrooms: null, bathrooms: null, parkingSpaces: null, propertyType: "", location: "", city: "", province: "" });

// --- The copy's own public address.
assert.equal(copySlug("garden-cottage", "old1", "AbCdEf123"), "garden-cottage-abcde");
assert.equal(copySlug(undefined, "old1", "XyZ12"), "old1-xyz12");
assert.equal(copySlug("", "old1", "XyZ12"), "old1-xyz12");

// --- Which listing a public address opens.
const rows = [
  { id: "sold1", slug: "garden-cottage", status: "Sold" },
  { id: "live1", slug: "garden-cottage", status: "Published" },
  { id: "garden-cottage", slug: "other", status: "Published" },
  { id: "offer1", slug: "flat", status: "Rented" },
  { id: "offer2", slug: "flat", status: "Under offer" },
];
assert.equal(pickBySlug(rows, "garden-cottage").id, "garden-cottage", "an exact id wins");
assert.equal(pickBySlug(rows.slice(0, 2), "garden-cottage").id, "live1", "a live listing wins over a sold one");
assert.equal(pickBySlug(rows, "flat").id, "offer2", "under offer is live too");
assert.equal(pickBySlug(rows.slice(0, 1), "garden-cottage").id, "sold1", "a sold one still opens when it is the only one");
assert.equal(pickBySlug(rows, "nothing"), null);

console.log("listing-copy: all passed");
