// Plain status labels for listers, telling a lister's own pause from a moderator's (lister console A2).
// Run: node tests/listing-labels.test.mjs
import assert from "node:assert/strict";

import { asWaitingFor, statusView } from "../src/lib/listing-labels.ts";
import { approvalMessage } from "../src/lib/moderation-decisions.ts";

const v = (status, extra = {}) => statusView({ status, ...extra });

assert.deepEqual(v("Published"), { label: "Live", tone: "good" });
assert.deepEqual(v("Submitted"), { label: "Waiting for review", tone: "soon" });
assert.deepEqual(v("Needs changes"), { label: "Sent back", tone: "late" });
assert.deepEqual(v("Under offer"), { label: "Under offer", tone: "soon" });
assert.deepEqual(v("Rented"), { label: "Let", tone: "neutral" });
assert.deepEqual(v("Sold"), { label: "Sold", tone: "neutral" });
assert.deepEqual(v("Draft"), { label: "Draft", tone: "neutral" });

// Paused: who paused it decides the words.
assert.deepEqual(v("Paused", { pausedBy: "owner" }), { label: "Paused", tone: "neutral" });
assert.deepEqual(v("Paused", { pausedBy: "moderator" }), { label: "Taken out of search", tone: "late" });
assert.deepEqual(v("Paused"), { label: "Taken out of search", tone: "late" }); // legacy: no lister screen ever paused
assert.deepEqual(v("Paused", { pausedBy: "payment" }), { label: "Paused: payment due", tone: "late" });

// Archived: only the lister's own withdrawal reads "Withdrawn".
assert.deepEqual(v("Archived", { archivedReason: "withdrawn" }), { label: "Withdrawn", tone: "neutral" });
assert.deepEqual(v("Archived", { archivedReason: "rejected" }), { label: "Not approved", tone: "late" });
assert.deepEqual(v("Archived"), { label: "Not approved", tone: "late" }); // legacy archives were staff decisions

// The pause and archive reasons only matter for those statuses.
assert.deepEqual(v("Published", { pausedBy: "owner", archivedReason: "withdrawn" }), { label: "Live", tone: "good" });

// Unknown values fall back to the stored words, never to an empty chip.
assert.deepEqual(v("Weird"), { label: "Weird", tone: "neutral" });

// Approved: waiting to be covered (lister console A3).
assert.deepEqual(v("Approved"), { label: "Waiting for payment", tone: "soon" });
assert.deepEqual(v("Approved", { waitingFor: "payment" }), { label: "Waiting for payment", tone: "soon" });
assert.deepEqual(v("Approved", { waitingFor: "room" }), { label: "Waiting for room on your plan", tone: "soon" });
assert.deepEqual(v("Published", { waitingFor: "room" }), { label: "Live", tone: "good" }, "only Approved waits");
assert.equal(asWaitingFor("room"), "room");
assert.equal(asWaitingFor("payment"), "payment");
assert.equal(asWaitingFor("soon"), undefined);

// What the moderator is told after approving.
assert.equal(approvalMessage(null), "Approved: the listing is live.");
assert.equal(approvalMessage("payment"), "Approved: it goes live once it's paid for.");
assert.equal(approvalMessage("room"), "Approved: it goes live once their plan has room.");

console.log("listing-labels: all passed");
