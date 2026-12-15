// Counts and wording on the lister console (lister console A1).
// Run: node tests/console-wording.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { countOf } from "../src/lib/formatters.ts";

// "1 person", never "1 people"; numbers grouped as prices are.
assert.equal(countOf(1, "person", "people"), "1 person");
assert.equal(countOf(3, "person", "people"), "3 people");
assert.equal(countOf(0, "person", "people"), "0 people");
assert.equal(countOf(1258, "view"), "1,258 views");
assert.equal(countOf(1, "bed"), "1 bed");
assert.equal(countOf("2", "bath"), "2 baths");
assert.equal(countOf(1.5, "bath"), "1.5 baths", "never rounded");

// Plain names on every screen a lister or staff member reads (spec 5, wording).

const SCREENS = [
  "src/app/agent/dashboard/page.tsx",
  "src/components/listing-detail.tsx",
  "src/components/seller-report.tsx",
  "src/app/console/listings/listing-drawer.tsx",
];
for (const file of SCREENS) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.ok(!/["'>`]\s*Speed to lead/.test(text), `${file}: "Speed to lead" is "Reply time"`);
  assert.ok(!/["'>`]\s*Contact clicks/.test(text), `${file}: "Contact clicks" is "Phone and WhatsApp taps"`);
  assert.ok(!/contact clicks are counted/i.test(text), `${file}: counting note still says contact clicks`);
}
