// The response headers every page carries (src/lib/security-headers.ts, used
// by next.config.ts): audit item 1.2 and tracker 3.12.
import assert from "node:assert/strict";

import { contentSecurityPolicy, securityHeaders } from "../src/lib/security-headers.ts";

const live = { production: true, emulators: false, showcase: false, authDomain: "dynasty-estates.firebaseapp.com" };
const local = { production: false, emulators: true, showcase: false, authDomain: "demo-dynasty-dev.firebaseapp.com" };

const header = (env, key) => securityHeaders(env).find((h) => h.key === key)?.value;
const directive = (policy, name) => {
  const found = policy.split("; ").find((d) => d === name || d.startsWith(`${name} `));
  return found ? found.split(" ").slice(1) : null;
};

// The policy is enforced, no longer report-only.
assert.equal(header(live, "Content-Security-Policy"), contentSecurityPolicy(live));
assert.equal(header(live, "Content-Security-Policy-Report-Only"), undefined, "not report-only any more");

// HTTPS only on the live site, for a year; not sent in local development.
assert.equal(header(live, "Strict-Transport-Security"), "max-age=31536000");
assert.equal(header(local, "Strict-Transport-Security"), undefined);

// Showcase Mode (spec 2026-12-17, 7.2): the private showcase tells search
// engines to stay out on every response; live never sends the header.
assert.equal(header(live, "X-Robots-Tag"), undefined, "live stays indexable");
assert.equal(header({ ...live, showcase: true }, "X-Robots-Tag"), "noindex, nofollow");

// The headers that were already there stay.
assert.equal(header(live, "Cross-Origin-Opener-Policy"), "same-origin-allow-popups", "Google's sign-in pop-up still reports back");
assert.equal(header(live, "X-Frame-Options"), "SAMEORIGIN");
assert.equal(header(live, "X-Content-Type-Options"), "nosniff");
assert.equal(header(live, "Referrer-Policy"), "strict-origin-when-cross-origin");
assert.equal(header(live, "Permissions-Policy"), "camera=(), microphone=(), geolocation=(self)");

const policy = contentSecurityPolicy(live);
assert.ok(!/vercel/i.test(policy), "the Vercel hosts went with the Vercel deployment");
assert.deepEqual(directive(policy, "object-src"), ["'none'"]);
assert.deepEqual(directive(policy, "frame-ancestors"), ["'self'"]);
assert.deepEqual(directive(policy, "base-uri"), ["'self'"]);
assert.deepEqual(directive(policy, "form-action"), ["'self'"]);
assert.ok(!directive(policy, "script-src").includes("'unsafe-eval'"), "no eval on the live site");
assert.ok(directive(contentSecurityPolicy(local), "script-src").includes("'unsafe-eval'"), "development needs eval");

// Sign-in, Firebase, maps, photos and tours keep working.
for (const [name, source] of [
  ["script-src", "https://apis.google.com"],
  ["script-src", "https://www.gstatic.com"],
  ["connect-src", "https://*.googleapis.com"],
  ["connect-src", "https://dynasty-estates.firebaseapp.com"],
  ["frame-src", "https://dynasty-estates.firebaseapp.com"],
  ["frame-src", "https://accounts.google.com"],
  ["frame-src", "https://maps.google.com"],
  ["frame-src", "https://www.youtube-nocookie.com"],
  ["frame-src", "https://player.vimeo.com"],
  ["frame-src", "https://my.matterport.com"],
  ["img-src", "https://firebasestorage.googleapis.com"],
  ["img-src", "https://images.unsplash.com"],
  ["img-src", "https://tile.openstreetmap.org"],
]) {
  assert.ok(directive(policy, name)?.includes(source), `${name} allows ${source}`);
}

// The local emulators (127.0.0.1) are allowed only when the site uses them.
assert.ok(!policy.includes("127.0.0.1"), "never on the live site");
const emulated = contentSecurityPolicy(local);
for (const name of ["connect-src", "img-src", "frame-src", "media-src"]) {
  assert.ok(directive(emulated, name).includes("http://127.0.0.1:*"), `${name} reaches the emulators`);
}

console.log("security headers: all passed");
