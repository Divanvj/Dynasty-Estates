// One listing score, used by the wizard, the lists, the listing page and moderation (lister console A2).
// Run: node tests/listing-score.test.mjs
import assert from "node:assert/strict";

import {
  BACKUP_FEATURES,
  isScoreKey,
  listingScore,
  SCORE_FIX,
  SCORE_WEIGHTS,
  scoreInputFromDoc,
} from "../src/lib/listing-score.ts";

const full = {
  photoCount: 8,
  descriptionLength: 300,
  floorSizeSqm: 180,
  hasFloorPlan: true,
  hasTour: true,
  hasShowDay: true,
  hasTrueCost: true,
  hasBackup: true,
};

// The weights add up to 100, and each item counts its own weight.
assert.equal(Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0), 100);
assert.equal(listingScore(full).score, 100);
assert.equal(listingScore({ ...full, photoCount: 7 }).score, 75);
assert.equal(listingScore({ ...full, descriptionLength: 299, hasBackup: false }).score, 80);
assert.equal(listingScore({ ...full, floorSizeSqm: null }).score, 90);
assert.equal(listingScore({ ...full, floorSizeSqm: 0 }).score, 90);
assert.equal(
  listingScore({ photoCount: 0, descriptionLength: 0, floorSizeSqm: null, hasFloorPlan: false, hasTour: false, hasShowDay: false, hasTrueCost: false, hasBackup: false }).score,
  0,
);

// Items come in weight order, each with its points, a label and a tip.
const { items } = listingScore({ ...full, hasTour: false });
assert.deepEqual(items.map((i) => i.key), ["photos", "description", "truecost", "size", "floorplan", "tour", "showday", "backup"]);
assert.equal(items.find((i) => i.key === "tour").done, false);
assert.equal(items.find((i) => i.key === "tour").points, 10);
for (const item of items) {
  assert.ok(item.label.length > 3 && item.tip.length > 10, `${item.key} has words`);
  assert.equal(item.label[0], item.label[0].toUpperCase(), `${item.key} label in sentence case`);
}

// Every item opens a wizard step and has a link label.
for (const key of Object.keys(SCORE_WEIGHTS)) {
  assert.ok(SCORE_FIX[key].step >= 1 && SCORE_FIX[key].step <= 6, `${key} step`);
  assert.ok(SCORE_FIX[key].label.length > 3, `${key} fix label`);
}
assert.equal(SCORE_FIX.size.step, 2);
assert.equal(SCORE_FIX.backup.step, 3);
assert.equal(SCORE_FIX.truecost.step, 4);
assert.equal(SCORE_FIX.photos.step, 5);

assert.equal(isScoreKey("truecost"), true);
assert.equal(isScoreKey("photos"), true);
assert.equal(isScoreKey("quality"), false);
assert.equal(isScoreKey("constructor"), false);
assert.equal(isScoreKey(null), false);

// Stored listing fields.
// A rental's monthly cost is the deposit; a sale's is the rates (the levy is "if any").
assert.equal(scoreInputFromDoc({ listingType: "rent", depositRequired: "R 9,000" }).hasTrueCost, true);
assert.equal(scoreInputFromDoc({ listingType: "rent", ratesAndTaxes: "R 900" }).hasTrueCost, false);
assert.equal(scoreInputFromDoc({ listingType: "sale", monthlyLevy: "R 1,200" }).hasTrueCost, false);
assert.equal(scoreInputFromDoc({ listingType: "sale", ratesAndTaxes: "R 1,950" }).hasTrueCost, true);
assert.equal(scoreInputFromDoc({ ratesAndTaxes: "  " }).hasTrueCost, false);
assert.deepEqual(BACKUP_FEATURES, ["solar_system", "inverter_battery", "borehole", "water_tanks"]);
assert.equal(scoreInputFromDoc({ features: ["pool", "borehole"] }).hasBackup, true);
assert.equal(scoreInputFromDoc({ features: ["pool"] }).hasBackup, false);
assert.equal(scoreInputFromDoc({ image: "https://x/a.jpg" }).photoCount, 1);
assert.equal(scoreInputFromDoc({ gallery: ["a", "b", "c"], image: "a" }).photoCount, 3);
assert.equal(scoreInputFromDoc({}).photoCount, 0);
assert.equal(scoreInputFromDoc({ description: "  ab  " }).descriptionLength, 2);
assert.equal(scoreInputFromDoc({ floorSizeSqm: "180" }).floorSizeSqm, 180);
assert.equal(scoreInputFromDoc({ floorSizeSqm: 0 }).floorSizeSqm, null);
assert.equal(scoreInputFromDoc({ floorPlanUrl: "https://x/p.pdf" }).hasFloorPlan, true);
assert.equal(scoreInputFromDoc({ floorPlanUrl: "" }).hasFloorPlan, false);
assert.equal(scoreInputFromDoc({ virtualTourUrl: "https://youtu.be/x" }).hasTour, true);
const dec15 = new Date(2026, 11, 15, 10, 0);
assert.equal(scoreInputFromDoc({ onShow: { isoDate: "2026-12-20" } }, dec15).hasShowDay, true);
assert.equal(scoreInputFromDoc({ onShow: { isoDate: "2026-12-14" } }, dec15).hasShowDay, true, "yesterday's still shows, as on the listing page");
assert.equal(scoreInputFromDoc({ onShow: { isoDate: "2026-12-13" } }, dec15).hasShowDay, false, "a past show day earns nothing");
assert.equal(scoreInputFromDoc({ onShow: { date: "Sunday" } }, dec15).hasShowDay, false, "no date to check: not advertised");
assert.equal(scoreInputFromDoc({ onShow: null }).hasShowDay, false);
assert.equal(
  listingScore(scoreInputFromDoc({ gallery: Array(8).fill("u"), description: "x".repeat(300), listingType: "sale", ratesAndTaxes: "R 1" })).score,
  55,
);

console.log("listing-score: all passed");
