// The status moves a lister may make on their own listing (S1-8, lister console A2):
// under offer and back, pause, put back, withdraw.
// Run: node tests/listing-status.test.mjs   (Node 24 strips the TypeScript types)
import assert from "node:assert/strict";

import { isOwnerMove, missingEssentials, MOVE_COPY, OWNER_MOVES, ownerMoves, planOwnerMove, PUT_BACK_DAYS } from "../src/lib/listing-status.ts";

const NOW = "2026-12-15T10:00:00.000Z";
const daysAgo = (d, ms = 0) => new Date(Date.parse(NOW) - d * 86_400_000 - ms).toISOString();
const ok = (l, m) => {
  const p = planOwnerMove(l, m, NOW);
  assert.ok(p.ok, `${m} from ${l.status}: ${p.message}`);
  return p;
};
const no = (l, m) => {
  const p = planOwnerMove(l, m, NOW);
  assert.equal(p.ok, false, `${m} from ${l.status} must be refused`);
  assert.ok(p.message.length > 10, `${m} from ${l.status} says why`);
  return p;
};
const PAUSE_FIELDS = ["pausedBy", "pausedAt", "pausedFrom"];

assert.equal(PUT_BACK_DAYS, 30);

// Under offer and back: only between the two live statuses.
let p = ok({ status: "Published" }, "underOffer");
assert.equal(p.status, "Under offer");
assert.equal(p.action, "listing.underOffer");
assert.equal(p.checkPlan, false);
p = ok({ status: "Under offer" }, "backOnMarket");
assert.equal(p.status, "Published");
assert.equal(p.action, "listing.backOnMarket");
for (const s of ["Draft", "Submitted", "Needs changes", "Approved", "Sold", "Rented", "Paused", "Archived", "", "published"]) {
  no({ status: s }, "underOffer");
  no({ status: s }, "backOnMarket");
}
no({ status: "Paused", pausedBy: "owner", pausedAt: NOW }, "underOffer");

// Pause: a live listing only, remembering who and what it was.
p = ok({ status: "Published" }, "pause");
assert.equal(p.status, "Paused");
assert.deepEqual(p.set, { pausedBy: "owner", pausedAt: NOW, pausedFrom: "Published" });
assert.deepEqual(p.clear, []);
assert.equal(p.action, "listing.pause");
assert.equal(p.checkPlan, false);
assert.equal(ok({ status: "Under offer" }, "pause").set.pausedFrom, "Under offer");
for (const s of ["Draft", "Submitted", "Needs changes", "Approved", "Sold", "Rented", "Paused", "Archived"]) no({ status: s }, "pause");

// Put back: the owner's own pause, straight back within 30 days, through review after.
p = ok({ status: "Paused", pausedBy: "owner", pausedAt: daysAgo(30), pausedFrom: "Under offer" }, "putBack");
assert.equal(p.status, "Under offer");
assert.deepEqual(p.clear, PAUSE_FIELDS);
assert.equal(p.action, "listing.putBack");
assert.equal(p.checkPlan, true);
assert.equal(ok({ status: "Paused", pausedBy: "owner", pausedAt: daysAgo(2), pausedFrom: "Published" }, "putBack").status, "Published");
assert.equal(ok({ status: "Paused", pausedBy: "owner", pausedAt: daysAgo(2) }, "putBack").status, "Published"); // no pausedFrom: live
p = ok({ status: "Paused", pausedBy: "owner", pausedAt: daysAgo(30, 1), pausedFrom: "Published" }, "putBack");
assert.equal(p.status, "Submitted");
assert.deepEqual(p.clear, PAUSE_FIELDS);
assert.equal(p.action, "listing.putBackForReview");
assert.equal(p.checkPlan, false);
// A pause with no readable time can't prove it is recent: it goes through review.
assert.equal(ok({ status: "Paused", pausedBy: "owner" }, "putBack").status, "Submitted");
assert.equal(ok({ status: "Paused", pausedBy: "owner", pausedAt: "garbage" }, "putBack").status, "Submitted");
// A pause from the future (clock skew) is treated as just made.
assert.equal(ok({ status: "Paused", pausedBy: "owner", pausedAt: "2026-12-16T10:00:00.000Z" }, "putBack").status, "Published");
// Nobody else's pause is lifted by the owner.
assert.match(no({ status: "Paused", pausedBy: "moderator", pausedAt: daysAgo(1) }, "putBack").message, /moderators/);
assert.match(no({ status: "Paused", pausedBy: "payment", pausedAt: daysAgo(1) }, "putBack").message, /payment/);
assert.match(no({ status: "Paused" }, "putBack").message, /moderators/); // legacy pause = a moderator's
for (const s of ["Published", "Under offer", "Draft", "Archived"]) no({ status: s, pausedBy: "owner", pausedAt: NOW }, "putBack");

// Withdraw: anything not already closed, after which it can come back only as a copy.
for (const s of ["Draft", "Submitted", "Needs changes", "Approved", "Published", "Under offer", "Paused"]) {
  p = ok({ status: s, pausedBy: "moderator" }, "withdraw");
  assert.equal(p.status, "Archived");
  assert.deepEqual(p.set, { archivedReason: "withdrawn", withdrawnAt: NOW });
  assert.deepEqual(p.clear, PAUSE_FIELDS);
  assert.equal(p.action, "listing.withdraw");
  assert.equal(p.checkPlan, false);
}
for (const s of ["Sold", "Rented", "Archived"]) no({ status: s }, "withdraw");

// What the menu offers is exactly what the planner accepts.
assert.deepEqual(ownerMoves({ status: "Published" }, NOW), ["underOffer", "pause", "withdraw"]);
assert.deepEqual(ownerMoves({ status: "Under offer" }, NOW), ["backOnMarket", "pause", "withdraw"]);
assert.deepEqual(ownerMoves({ status: "Paused", pausedBy: "owner", pausedAt: NOW, pausedFrom: "Published" }, NOW), ["putBack", "withdraw"]);
assert.deepEqual(ownerMoves({ status: "Paused" }, NOW), ["withdraw"]);
assert.deepEqual(ownerMoves({ status: "Needs changes" }, NOW), ["withdraw"]);
assert.deepEqual(ownerMoves({ status: "Sold" }, NOW), []);
assert.deepEqual(ownerMoves({ status: "Archived", archivedReason: "withdrawn" }, NOW), []);

// What the route accepts as a request.
for (const move of OWNER_MOVES) assert.equal(isOwnerMove(move), true, move);
for (const value of [null, undefined, "", "Published", "Under offer", "Paused", "PAUSE", 1, {}, ["pause"]]) {
  assert.equal(isOwnerMove(value), false, String(value));
}

// Every move has its wording, so no state renders a blank button or an empty confirmation.
// "submit" has no menu button: the wizard sends it.
for (const move of OWNER_MOVES.filter((m) => m !== "submit")) {
  const copy = MOVE_COPY[move];
  for (const key of ["button", "title", "body", "confirm"]) {
    assert.equal(typeof copy[key], "string", `${move}.${key}`);
    assert.ok(copy[key].trim().length > 0, `${move}.${key} is empty`);
  }
}

// Send for review (lister console A3): the server moves a draft to Submitted.
const draft = { status: "Draft" };
const sent = planOwnerMove(draft, "submit", NOW);
assert.equal(sent.status, "Submitted");
assert.deepEqual(sent.set, { submittedAt: NOW });
assert.equal(sent.action, "listing.submit");
assert.equal(planOwnerMove({ status: "Needs changes" }, "submit", NOW).status, "Submitted");
for (const status of ["Submitted", "Approved", "Published", "Paused", "Archived"]) {
  assert.equal(planOwnerMove({ status }, "submit", NOW).ok, false, status);
}
assert.match(planOwnerMove({ status: "Published" }, "submit", NOW).message, /already live/);
assert.ok(!ownerMoves(draft, NOW).includes("submit"), "the wizard sends it, not the More menu");
assert.ok(!ownerMoves({ status: "Needs changes" }, NOW).includes("submit"));

// What a listing needs before review, in the wizard's own words (checked again by the server).
const complete = { title: "Home", price: "1 500 000", description: "Light and quiet", city: "Durban", province: "KwaZulu-Natal", type: "House", beds: 3, baths: 2, image: "https://x/p.jpg", listingType: "sale" };
assert.deepEqual(missingEssentials(complete), []);
assert.deepEqual(missingEssentials({ ...complete, beds: 0, baths: 0 }), [], "none is an answer");
assert.deepEqual(missingEssentials({ ...complete, image: "", city: " " }), ["the city", "a photo"]);
assert.deepEqual(missingEssentials({ ...complete, price: "", listingType: "rent", beds: null }), ["the rent", "the bedrooms"]);
assert.equal(missingEssentials({}).length, 9);

console.log("listing-status: ok");
