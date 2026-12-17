// The Showcase entry in the developer console's sidebar (spec
// docs/superpowers/specs/2026-12-17-showcase-design.md, 7.3): the switch page
// in the showcase, and only a link out to it on live.
import assert from "node:assert/strict";

import { showcaseNavItem } from "../src/app/console/_lib/showcase-nav.ts";
import { SHOWCASE_ORIGIN } from "../src/lib/site-mode.ts";

assert.deepEqual(showcaseNavItem("showcase", SHOWCASE_ORIGIN), { href: "/console/showcase", label: "Showcase", external: false });
assert.deepEqual(showcaseNavItem("live", SHOWCASE_ORIGIN), { href: `${SHOWCASE_ORIGIN}/console/showcase`, label: "Open showcase", external: true });
assert.equal(SHOWCASE_ORIGIN, "https://showcase.dynastyestates.co.za");

console.log("showcase console: all assertions passed");
