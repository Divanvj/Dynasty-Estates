// The home hero's slideshow timing (src/lib/hero-timing.ts), shared by the
// slideshow's clock and the CSS animations in globals.css. They used to be
// kept in step by a comment ("Matches .hero-slide in globals.css").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { HERO_DWELL_MS, HERO_FADE_MS, HERO_ZOOM_MS, heroTimingStyle } from "../src/lib/hero-timing.ts";

// Owner, 17 Dec 2026: the pictures change fast enough to be seen.
assert.equal(HERO_DWELL_MS, 8_000);
assert.equal(HERO_FADE_MS, 3_200);
// A picture zooms from the start of its fade-in to the end of its fade-out.
assert.equal(HERO_ZOOM_MS, 14_400);

assert.deepEqual(heroTimingStyle(), { "--hero-fade-ms": "3200ms", "--hero-zoom-ms": "14400ms" });

// The CSS reads the durations from the custom properties, not its own copies.
const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const start = css.indexOf(".hero-slide {");
const end = css.indexOf(".home-hero-cine {");
assert.ok(start > 0 && end > start, "the .hero-slide block is still where the test expects it");
const block = css.slice(start, end);
assert.match(block, /var\(--hero-fade-ms/);
assert.match(block, /var\(--hero-zoom-ms/);
assert.doesNotMatch(block, /2600ms/);
assert.doesNotMatch(block, /125s/);

console.log("hero-timing: ok");
