// Listing insights (tracker 2.22): demand counts, review words, week on week.
// Run: node tests/listing-insights.test.mjs
import assert from "node:assert/strict";

import { PRICE_CUT_FRACTION, countDemand, cutPrice, demandSentences } from "../src/lib/listing-demand.ts";
import { reviewWords } from "../src/lib/listing-review.ts";
import { weekChangeWords, weekOnWeek } from "../src/lib/listing-stats.ts";

// --- demand: people, not searches; the owner never counts --------------------------------
const s = (uid, alerts, matchesNow, matchesAfterCut) => ({ uid, alerts, matchesNow, matchesAfterCut });
let d = countDemand("owner", ["a", "b", "owner", "", "a"], [
  s("c", true, true, true),
  s("c", false, true, true), // a second search by the same person
  s("d", false, true, true), // alerts off: not e-mailed
  s("e", true, false, true), // only matches at the lower price
  s("f", false, false, true),
  s("owner", true, true, true),
  s("g", true, true, false), // a minimum price the cut would fall below
]);
assert.equal(d.savers, 2, "a and b; the owner and blanks don't count");
assert.equal(d.searchers, 3, "c, d and g match today");
assert.equal(d.newSearchersAtCut, 2, "e and f match only at the lower price");
assert.equal(d.priceCutAudience, 4, "savers a, b plus alerting matches at the cut c, e");
assert.equal(d.cutPercent, 5);
assert.equal(PRICE_CUT_FRACTION, 0.05);
assert.equal(cutPrice(2_000_000), 1_900_000);
assert.equal(cutPrice(9_999), 9_499);

d = countDemand("owner", [], []);
assert.deepEqual(d, { searchers: 0, savers: 0, priceCutAudience: 0, newSearchersAtCut: 0, cutPercent: 5 });
assert.deepEqual(demandSentences(d), ["No saved search matches this home yet.", "Nobody has saved this home yet."], "no price-cut lines when nobody would hear");
assert.deepEqual(demandSentences({ searchers: 1, savers: 1, priceCutAudience: 1, newSearchersAtCut: 1, cutPercent: 5 }), [
  "1 person has a saved search this home matches.",
  "1 person saved this home.",
  "A 5% price cut would be e-mailed to up to 1 person.",
  "At 5% less, it would also match the saved searches of 1 person.",
]);
assert.match(demandSentences({ searchers: 3, savers: 2, priceCutAudience: 4, newSearchersAtCut: 0, cutPercent: 5 })[0], /^3 people have/);

// --- review words: only while there is a review to explain --------------------------------
for (const status of ["Published", "Under offer", "Sold", "Rented", "Weird", ""]) assert.equal(reviewWords(status, "note"), null, status);
assert.equal(reviewWords("Submitted").tone, "info");
assert.equal(reviewWords("Submitted").edit, false);
assert.equal(reviewWords("Needs changes", "Add photos").tone, "attention");
assert.equal(reviewWords("Needs changes", "Add photos").edit, true);
assert.match(reviewWords("Needs changes", "Add photos").detail, /note below/);
assert.doesNotMatch(reviewWords("Needs changes", "  ").detail, /note below/, "a blank note is no note");
// Approved waits for cover (lister console A3): it isn't "live in a moment".
assert.equal(reviewWords("Approved", null, { waitingFor: "payment" }).title, "Approved: waiting for payment");
assert.match(reviewWords("Approved", null, { waitingFor: "payment" }).detail, /goes live once it's paid for/);
assert.equal(reviewWords("Approved", null, { waitingFor: "payment" }).tone, "attention");
assert.equal(reviewWords("Approved", null, { waitingFor: "room" }).title, "Approved: waiting for room on your plan");
assert.match(reviewWords("Approved", null, { waitingFor: "room" }).detail, /paus|withdraw|sold/);
assert.equal(reviewWords("Approved").title, "Approved", "no wait recorded: as before");
assert.equal(reviewWords("Archived", "Duplicate of another listing").title, "Not approved");
assert.equal(reviewWords("Archived").title, "Not approved"); // legacy archives were staff decisions
assert.equal(reviewWords("Archived", "old note", { archivedReason: "withdrawn" }).title, "Withdrawn by you");
assert.equal(reviewWords("Archived", "old note", { archivedReason: "withdrawn" }).quoteNote, false);
assert.equal(reviewWords("Archived", "Duplicate", { archivedReason: "rejected" }).quoteNote, true);
assert.equal(reviewWords("Paused", "old note", { pausedBy: "owner" }).title, "Paused by you");
assert.equal(reviewWords("Paused", "old note", { pausedBy: "owner" }).quoteNote, false);
assert.equal(reviewWords("Paused", "old note", { pausedBy: "owner" }).edit, false);
assert.equal(reviewWords("Paused", "Wrong address", { pausedBy: "moderator" }).title, "Taken out of search by Dynasty");
assert.equal(reviewWords("Paused", "Wrong address").title, "Taken out of search by Dynasty"); // legacy = a moderator's
assert.equal(reviewWords("Paused", null, { pausedBy: "payment" }).title, "Paused: payment due");
assert.equal(reviewWords("Paused", "Wrong address").edit, true);
assert.equal(reviewWords("Draft").edit, true);
for (const status of ["Draft", "Submitted", "Needs changes", "Approved", "Paused", "Archived"]) {
  assert.doesNotMatch(reviewWords(status, "x").detail, /working day|hours?\b/, `${status}: no promise about review times`);
}

// --- week on week ---------------------------------------------------------------------------
assert.equal(weekOnWeek([1, 2, 3]), null);
assert.deepEqual(weekOnWeek([9, 9, ...Array(7).fill(1), ...Array(7).fill(2)]), { lastWeek: 7, thisWeek: 14 }, "only the last 14 days");
assert.equal(weekChangeWords({ thisWeek: 4, lastWeek: 2 }), "4 this week, 2 more than the week before.");
assert.equal(weekChangeWords({ thisWeek: 1, lastWeek: 3 }), "1 this week, 2 fewer than the week before.");
assert.equal(weekChangeWords({ thisWeek: 3, lastWeek: 3 }), "3 this week, the same as the week before.");
assert.equal(weekChangeWords({ thisWeek: 0, lastWeek: 0 }), "None this week or the week before.");

console.log("listing insights: all assertions passed");
