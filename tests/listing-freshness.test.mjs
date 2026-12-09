// "Listed 3 days ago" / "Updated yesterday" (tracker 2.25). Run: node tests/listing-freshness.test.mjs
import assert from "node:assert/strict";

import { calendarDaysBetween, freshnessLabel } from "../src/lib/listing-freshness.ts";

// 9 Dec 2026, 10:00 SAST.
const NOW = Date.UTC(2026, 11, 9, 8);
const at = (iso) => Date.parse(iso);

// Calendar days in South African time, not 24-hour periods.
assert.equal(calendarDaysBetween(at("2026-12-09T05:00:00Z"), NOW), 0, "earlier today");
assert.equal(calendarDaysBetween(at("2026-12-08T22:30:00Z"), NOW), 0, "22:30 UTC on the 8th is already the 9th in SAST");
assert.equal(calendarDaysBetween(at("2026-12-08T22:00:00Z"), NOW), 0, "exactly midnight SAST is the 9th");
assert.equal(calendarDaysBetween(at("2026-12-08T21:59:00Z"), NOW), 1, "23:59 SAST on the 8th is yesterday");
assert.equal(calendarDaysBetween(at("2026-12-10T08:00:00Z"), NOW), 0, "never negative");

assert.equal(freshnessLabel("2026-12-09T06:00:00Z", undefined, NOW), "Listed today");
assert.equal(freshnessLabel("2026-12-08T06:00:00Z", undefined, NOW), "Listed yesterday");
assert.equal(freshnessLabel("2026-12-06T06:00:00Z", undefined, NOW), "Listed 3 days ago");
assert.equal(freshnessLabel("2026-10-11T06:00:00Z", undefined, NOW), "Listed 59 days ago");
assert.equal(freshnessLabel("2026-10-10T06:00:00Z", undefined, NOW), "Listed 2 months ago");
assert.equal(freshnessLabel("2026-06-01T06:00:00Z", undefined, NOW), "Listed 6 months ago");

// An update on a later day than publishing wins; one on the same day does not.
assert.equal(freshnessLabel("2026-12-01T06:00:00Z", "2026-12-08T09:00:00Z", NOW), "Updated yesterday");
assert.equal(freshnessLabel("2026-12-01T06:00:00Z", "2026-12-01T15:00:00Z", NOW), "Listed 8 days ago");
assert.equal(freshnessLabel("2026-12-01T06:00:00Z", "not a date", NOW), "Listed 8 days ago");

// Nothing to say without a publishing date.
assert.equal(freshnessLabel(undefined, "2026-12-08T09:00:00Z", NOW), null);
assert.equal(freshnessLabel("garbage", undefined, NOW), null);

console.log("listing freshness: all assertions passed");
