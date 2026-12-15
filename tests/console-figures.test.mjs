// Comparing a console figure with the period before it (lister console A1).
// Run: node tests/console-figures.test.mjs
import assert from "node:assert/strict";

import { COUNTING_SINCE, comparePeriods, VIEW_NOTE } from "../src/lib/console-figures.ts";
import { formatNumber } from "../src/lib/formatters.ts";

// console-figures groups digits itself (it imports nothing); it must match formatNumber.
for (const n of [5, 999, 1000, 1258, 1234567]) {
  assert.equal(comparePeriods(n, 0).text, `+${formatNumber(n)}`, `grouping of ${n}`);
}

assert.equal(COUNTING_SINCE, "2026-11-11");

// Nothing in either period: no chip at all.
assert.deepEqual(comparePeriods(0, 0), { kind: "none" });

// The previous period began before views were counted: never "+1,258".
assert.deepEqual(comparePeriods(1258, 0, { beforeStart: "2026-11-01" }), { kind: "counting", label: "Counting began 11 Nov" });
assert.deepEqual(comparePeriods(40, 10, { beforeStart: "2026-11-10" }), { kind: "counting", label: "Counting began 11 Nov" });

// A previous period wholly after 11 Nov that really was empty still shows the change.
assert.deepEqual(comparePeriods(5, 0, { beforeStart: "2026-11-11" }), { kind: "change", up: true, text: "+5" });
assert.deepEqual(comparePeriods(1258, 0), { kind: "change", up: true, text: "+1,258" });

assert.deepEqual(comparePeriods(7, 7), { kind: "same" });
assert.deepEqual(comparePeriods(118, 100), { kind: "change", up: true, text: "18%" });
assert.deepEqual(comparePeriods(94, 100), { kind: "change", up: false, text: "6%" });
assert.deepEqual(comparePeriods(3, 5, { unit: "count" }), { kind: "change", up: false, text: "−2" });

// What a view is, as /api/track counts it (30-minute repeat window, bot list).
assert.equal(
  VIEW_NOTE,
  "A view is one visit to the listing page. Repeat visits from the same connection within 30 minutes, and known bots, aren't counted.",
);
