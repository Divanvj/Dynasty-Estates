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

// The console screens, the staff drawer, and the Monday e-mail and its setting.
const SCREENS = [
  "src/app/agent/dashboard/page.tsx",
  "src/app/agent/enquiries/page.tsx",
  "src/app/agent/listings/page.tsx",
  "src/app/agent/market/page.tsx",
  "src/app/agency/page.tsx",
  "src/app/agency/team/page.tsx",
  "src/app/agency/enquiries/page.tsx",
  "src/app/seller/portal/page.tsx",
  "src/components/listing-detail.tsx",
  "src/components/seller-report.tsx",
  "src/app/console/listings/listing-drawer.tsx",
  "src/lib/server/mail-templates.ts",
  "src/lib/email-prefs.ts",
];
for (const file of SCREENS) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  // Any case, anywhere in the text: "Agency speed to lead" slipped past a capital-S check.
  // (The field name contactClicks has no space, so it never matches.)
  assert.ok(!/speed to lead/i.test(text), `${file}: "speed to lead" is "reply time"`);
  assert.ok(!/contact clicks/i.test(text), `${file}: "contact clicks" is "phone and WhatsApp taps"`);
}
