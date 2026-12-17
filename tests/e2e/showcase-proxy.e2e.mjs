// The showcase's wall itself (src/proxy.ts; spec
// docs/superpowers/specs/2026-12-17-showcase-design.md, 7.2), run through the
// e2e loader so Next's own request and response classes are used. Review
// finding 1: a page let through to a pass holder must say "private, no-store",
// or the CDN in front of App Hosting (which ignores the cookie) could hand the
// same page to the next visitor without one. Needs no emulator data.
import assert from "node:assert/strict";

const { NextRequest } = await import("next/server");
const { proxy } = await import("../../src/proxy.ts");
const { GATE_COOKIE, GATE_TTL_MS, signGate } = await import("../../src/lib/showcase-gate.ts");

const secret = "p".repeat(48);
process.env.SHOWCASE_GATE_SECRET = secret;
const pass = signGate({ uid: "u1", kind: "developer", expiresAt: Date.now() + GATE_TTL_MS }, secret);
const at = (path, withPass) =>
  proxy(new NextRequest(`https://showcase.dynastyestates.co.za${path}`, { headers: withPass ? { cookie: `${GATE_COOKIE}=${pass}` } : {} }));

process.env.NEXT_PUBLIC_SITE_MODE = "showcase";

// Without a pass: pages go to the closed page, API calls get 401, never cached.
let res = at("/for-sale/gauteng/pretoria", false);
assert.equal(res.status, 307);
assert.equal(res.headers.get("location"), "https://showcase.dynastyestates.co.za/showcase/closed?next=%2Ffor-sale%2Fgauteng%2Fpretoria");
assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
assert.equal(at("/api/market/sales", false).status, 401);
assert.equal(at("/to-rent/western-cape/cape.town", false).status, 307, "a dotted page address is still a page");

// With a pass: through, and private so no shared cache keeps it.
for (const path of ["/", "/for-sale/gauteng/pretoria", "/property/a-home", "/api/market/sales?kind=sale"]) {
  res = at(path, true);
  assert.equal(res.headers.get("x-middleware-next"), "1", `${path} passes`);
  assert.equal(res.headers.get("cache-control"), "private, no-store", `${path} is private`);
}

// Open files keep their own caching (they hold nothing private).
res = at("/_next/static/chunks/a.js", false);
assert.equal(res.headers.get("x-middleware-next"), "1");
assert.equal(res.headers.get("cache-control"), null);
assert.equal(at("/dynasty-logo.png", false).headers.get("cache-control"), null);

// Live: everything passes untouched.
process.env.NEXT_PUBLIC_SITE_MODE = "";
res = at("/for-sale/gauteng/pretoria", false);
assert.equal(res.headers.get("x-middleware-next"), "1");
assert.equal(res.headers.get("cache-control"), null);

console.log("showcase proxy: all assertions passed");
