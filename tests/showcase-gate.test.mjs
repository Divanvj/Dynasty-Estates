// The showcase's entry pass (spec docs/superpowers/specs/2026-12-17-showcase-design.md,
// 7.2): a signed cookie, and which paths stay open without one so that a
// closed showcase can still be signed in to and its nightly job still runs.
import assert from "node:assert/strict";

import { GATE_TTL_MS, gateDecision, signGate, verifyGate } from "../src/lib/showcase-gate.ts";

const secret = "s".repeat(40);
const now = Date.UTC(2027, 0, 10, 9);
const good = signGate({ uid: "u1", kind: "persona", expiresAt: now + GATE_TTL_MS }, secret);

assert.equal(GATE_TTL_MS, 8 * 60 * 60 * 1000, "8 hours");

// A pass is accepted only intact, unexpired and signed with this secret.
assert.deepEqual(verifyGate(good, now, secret), { uid: "u1", kind: "persona" });
assert.deepEqual(
  verifyGate(signGate({ uid: "d1", kind: "developer", expiresAt: now + 1 }, secret), now, secret),
  { uid: "d1", kind: "developer" },
);
assert.equal(verifyGate(good, now + GATE_TTL_MS, secret), null, "expired");
assert.equal(verifyGate(good, now, "t".repeat(40)), null, "other secret");
assert.equal(verifyGate(good.replace("persona", "developer"), now, secret), null, "tampered kind");
assert.equal(verifyGate(good.replace("u1", "u2"), now, secret), null, "tampered uid");
assert.equal(verifyGate(`${good}x`, now, secret), null, "tampered signature");
assert.equal(verifyGate("garbage", now, secret), null);
assert.equal(verifyGate("a.b.c.d.e", now, secret), null);
assert.equal(verifyGate("", now, secret), null);
assert.equal(verifyGate(undefined, now, secret), null);
assert.equal(verifyGate(good, now, "short"), null, "short secret fails closed");
assert.equal(verifyGate(good, now, ""), null, "no secret fails closed");

const at = (pathname, cookie, mode = "showcase", s = secret) => gateDecision({ mode, pathname, cookie, now, secret: s });

// Closed without a pass, open with one; live is never gated.
assert.equal(at("/", undefined), "closed");
assert.equal(at("/", good), "pass");
assert.equal(at("/", "garbage"), "closed");
assert.equal(at("/", good, "showcase", ""), "closed", "no secret configured");
assert.equal(at("/property/x", undefined, "live"), "pass", "live is never gated");
assert.equal(at("/console", undefined, "live", ""), "pass", "live needs no secret");

// What the closed page and sign-in need, and the nightly job, stay open.
for (const p of [
  "/showcase/closed",
  "/auth",
  "/auth/login",
  "/api/showcase/gate",
  "/api/platform/build",
  "/api/platform/status",
  "/api/cron/nightly",
  "/api/telemetry/error",
  "/_next/static/chunks/a.js",
  "/_next/image",
  "/favicon.ico",
  "/icon.png",
  "/robots.txt",
  "/hero/one.webp",
  "/dynasty-logo.png",
  "/auth/login-photo.jpg",
]) {
  assert.equal(at(p, undefined), "pass", p);
}

// Everything else, the sitemap included, stays behind the wall.
for (const p of [
  "/sitemap.xml",
  "/api/listings/abc/status",
  "/api/console/showcase",
  "/console",
  "/agency",
  "/search",
  "/property/a-home",
  "/authors",
  "/showcase",
  // A page address whose last part merely looks like a file name is still a
  // page (the area pages turn "cape.town" into Cape Town): review finding 2.
  "/to-rent/western-cape/cape.town",
  "/for-sale/eastern-cape/east.london",
  "/property/a.b",
  "/property/house.png",
  "/cape.town",
  "/hero/notes.town",
  "/agents/someone.webp/listings",
]) {
  assert.equal(at(p, undefined), "closed", p);
}

console.log("showcase-gate: all assertions passed");
