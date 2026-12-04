// Item 2.8: who may trigger an e-mail, and how many a day.
// Run: node tests/notify-limits.test.mjs   (Node 24 strips the TypeScript types)
import assert from "node:assert/strict";

import {
  INVITE_DAILY_CAP,
  INVITE_RESEND_WINDOW_MS,
  NOTIFY_DAILY_CAP,
  isVerifiedRecipient,
  isVerifiedSender,
  nextQuota,
  resendAllowed,
  sastDayKey,
} from "../src/lib/notify-limits.ts";

// --- isVerifiedSender -------------------------------------------------------

// A confirmed e-mail address (Google accounts always are).
assert.equal(isVerifiedSender({ email: "a@example.com", email_verified: true }), true);
// An unconfirmed one cannot make the site e-mail anyone.
assert.equal(isVerifiedSender({ email: "a@example.com", email_verified: false }), false);
assert.equal(isVerifiedSender({ email: "a@example.com" }), false);
// A phone sign-in was confirmed by SMS.
assert.equal(isVerifiedSender({ phone_number: "+27821234567" }), true);
assert.equal(isVerifiedSender({ phone_number: "" }), false);
// Developer accounts test the flows and are skipped by the verification e-mail (S1-6).
assert.equal(isVerifiedSender({ email: "dev@example.test", developer: true }), true);
assert.equal(isVerifiedSender({ email: "x@example.test", developer: "true" }), false);
assert.equal(isVerifiedSender({}), false);

// --- isVerifiedRecipient ----------------------------------------------------

// Alerts a person signed up for go only to an address they have confirmed, so
// an account opened with a stranger's address cannot e-mail the stranger nightly.
assert.equal(isVerifiedRecipient({ email: "a@example.com", emailVerified: true }), true);
assert.equal(isVerifiedRecipient({ email: "a@example.com", emailVerified: false }), false);
assert.equal(isVerifiedRecipient({ email: "dev@example.test", emailVerified: false, customClaims: { developer: true } }), true);
assert.equal(isVerifiedRecipient({ email: "a@example.com", emailVerified: false, customClaims: { role: "agent" } }), false);
assert.equal(isVerifiedRecipient({ emailVerified: true }), false);

// --- sastDayKey ---------------------------------------------------------------

// South Africa is UTC+2 all year: 22:00 UTC is already the next day.
assert.equal(sastDayKey(new Date("2026-12-04T21:59:59Z")), "20261204");
assert.equal(sastDayKey(new Date("2026-12-04T22:00:00Z")), "20261205");
assert.equal(sastDayKey(new Date("2026-12-31T23:30:00Z")), "20270101");

// --- nextQuota -----------------------------------------------------------------

assert.equal(NOTIFY_DAILY_CAP, 20);
assert.equal(INVITE_DAILY_CAP, 20);
// No record yet: the first send of the day.
assert.deepEqual(nextQuota(null, "20261204", 20), { allowed: true, quota: { day: "20261204", count: 1 } });
// Same day, under the cap: counted.
assert.deepEqual(nextQuota({ day: "20261204", count: 19 }, "20261204", 20), { allowed: true, quota: { day: "20261204", count: 20 } });
// Same day, at the cap: refused and not counted further.
assert.deepEqual(nextQuota({ day: "20261204", count: 20 }, "20261204", 20), { allowed: false, quota: { day: "20261204", count: 20 } });
// A new day starts again from one.
assert.deepEqual(nextQuota({ day: "20261203", count: 20 }, "20261204", 20), { allowed: true, quota: { day: "20261204", count: 1 } });
// A malformed record is treated as none.
assert.deepEqual(nextQuota({ day: 5, count: "x" }, "20261204", 20), { allowed: true, quota: { day: "20261204", count: 1 } });

// --- resendAllowed ---------------------------------------------------------------

assert.equal(INVITE_RESEND_WINDOW_MS, 24 * 60 * 60 * 1000);
const now = Date.parse("2026-12-04T12:00:00Z");
assert.equal(resendAllowed(null, now), true);
assert.equal(resendAllowed(now - INVITE_RESEND_WINDOW_MS - 1, now), true);
assert.equal(resendAllowed(now - INVITE_RESEND_WINDOW_MS + 60_000, now), false);
assert.equal(resendAllowed(now - 1000, now), false);

console.log("notify-limits: all checks passed");
