// Showcase Mode (docs/superpowers/specs/2026-12-17-showcase-design.md, 7.1):
// which mode a deployment runs in, and the guard that keeps showcase
// behaviour away from the live project (and live behaviour away from the
// showcase project).
import assert from "node:assert/strict";

import { assertSiteMode, cacheControlFor, showcaseMailSkipReason, siteModeOf, siteModeProblem, SHOWCASE_NO_STORE } from "../src/lib/site-mode.ts";

const live = { NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-estates" };
const show = { NEXT_PUBLIC_SITE_MODE: "showcase", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-showcase" };

// The mode: only the exact value "showcase" (trimmed) turns it on.
assert.equal(siteModeOf(live), "live");
assert.equal(siteModeOf(show), "showcase");
assert.equal(siteModeOf({ NEXT_PUBLIC_SITE_MODE: " showcase " }), "showcase", "trimmed");
assert.equal(siteModeOf({ NEXT_PUBLIC_SITE_MODE: "Showcase" }), "live", "exact value only");
assert.equal(siteModeOf({ NEXT_PUBLIC_SITE_MODE: "" }), "live");
assert.equal(siteModeOf({}), "live");

// The guard: the mode and the Firebase project must agree.
assert.equal(siteModeProblem(live), null);
assert.equal(siteModeProblem(show), null);
assert.match(siteModeProblem({ ...show, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-estates" }), /showcase.*dynasty-estates/i);
assert.match(siteModeProblem({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-showcase" }), /dynasty-showcase/);
assert.equal(siteModeProblem({ ...show, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-dynasty-dev" }), null, "emulators either way");
assert.equal(siteModeProblem({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-dynasty-dev" }), null, "emulators either way");
assert.throws(() => assertSiteMode({ ...show, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dynasty-estates" }), /dynasty-estates/);
assert.doesNotThrow(() => assertSiteMode(live));

// Mail: the showcase never sends.
assert.equal(showcaseMailSkipReason("live"), null);
assert.equal(showcaseMailSkipReason("showcase"), "Showcase: e-mail is never sent.");

// Caching: nothing behind the showcase's wall may be kept by a shared cache
// (the CDN in front of App Hosting ignores the pass cookie), so showcase
// responses are private; live keeps its own header.
assert.equal(SHOWCASE_NO_STORE, "private, no-store");
assert.equal(cacheControlFor("showcase", "public, s-maxage=21600"), "private, no-store");
assert.equal(cacheControlFor("live", "public, s-maxage=21600"), "public, s-maxage=21600");

console.log("site-mode: all assertions passed");
