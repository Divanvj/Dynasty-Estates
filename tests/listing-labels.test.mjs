// Plain status labels for listers, telling a lister's own pause from a moderator's (lister console A2).
// Run: node tests/listing-labels.test.mjs
import assert from "node:assert/strict";

import { statusView } from "../src/lib/listing-labels.ts";

const v = (status, extra = {}) => statusView({ status, ...extra });

assert.deepEqual(v("Published"), { label: "Live", tone: "good" });
assert.deepEqual(v("Submitted"), { label: "Waiting for review", tone: "soon" });
assert.deepEqual(v("Needs changes"), { label: "Sent back", tone: "late" });
assert.deepEqual(v("Under offer"), { label: "Under offer", tone: "soon" });
assert.deepEqual(v("Rented"), { label: "Let", tone: "neutral" });
assert.deepEqual(v("Sold"), { label: "Sold", tone: "neutral" });
assert.deepEqual(v("Draft"), { label: "Draft", tone: "neutral" });
assert.deepEqual(v("Approved"), { label: "Approved", tone: "soon" }); // A3 makes this "Waiting for payment"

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

console.log("listing-labels: all passed");
