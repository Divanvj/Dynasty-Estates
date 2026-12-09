// Console part 4 (management): enquiry rules. Run: node tests/console-part4.test.mjs
import assert from "node:assert/strict";

import { agentPlans } from "../src/lib/pricing.ts";
import { checkInvite, cleanDisplayName } from "../src/lib/console-users.ts";
import { ACTION_STATUS, NOTE_REQUIRED, allowedActions, titleConfirmed } from "../src/lib/console-listings.ts";
import {
  SELF_DELETE_SIGN_IN_WINDOW_S,
  STRIP_FIELDS,
  confirmationMatches,
  deletionRefusal,
  selfDeletionRefusal,
  signInTooOld,
  withdrawnStatus,
} from "../src/lib/account-deletion.ts";
import { NUDGE_GAP_MS, cleanText, maskIdNumber, nudgeAllowed, requestedPlanId, stagePatch } from "../src/lib/console-enquiries.ts";
import { FIXABLE_CHECKS, INTEGRITY_FIX, MAX_FIX_ITEMS, fixIds, fixSummary, isFixableCheck } from "../src/lib/integrity-fixes.ts";
import { MAIL_RETRY_DAYS, NOT_RESENT, mayResend, resendExpired } from "../src/lib/mail-retry.ts";

const NOW = Date.UTC(2026, 11, 7, 10);

// --- stage moves: the first reply is recorded once, as the owner's own change does ----
assert.deepEqual(stagePatch({ status: "new", firstRespondedAt: null }, "contacted", NOW), { status: "contacted", updatedAt: NOW, firstRespondedAt: NOW });
assert.deepEqual(stagePatch({ status: "contacted", firstRespondedAt: 5 }, "viewing", NOW), { status: "viewing", updatedAt: NOW });
assert.deepEqual(stagePatch({ status: "new", firstRespondedAt: null }, "new", NOW), { status: "new", updatedAt: NOW });
assert.deepEqual(stagePatch({ status: "new", firstRespondedAt: 9 }, "lost", NOW), { status: "lost", updatedAt: NOW }, "already replied once");

// --- ID numbers are never shown whole --------------------------------------------------
assert.equal(maskIdNumber("8001015009087"), "•••••••••9087");
assert.equal(maskIdNumber("800101 5009 087"), "•••••••••9087");
assert.equal(maskIdNumber("1234"), "••••");
assert.equal(maskIdNumber(undefined), null);

// --- nudges: at most once a day ----------------------------------------------------------
assert.equal(nudgeAllowed(null, NOW), true);
assert.equal(nudgeAllowed(NOW - NUDGE_GAP_MS + 1, NOW), false);
assert.equal(nudgeAllowed(NOW - NUDGE_GAP_MS, NOW), true);

// --- which plan a package request asks for --------------------------------------------------
assert.equal(requestedPlanId("Package request: Agent plan Team · 25 live listings · R 799 a month", agentPlans), "team");
assert.equal(requestedPlanId("Package request: Agent plan Enterprise · 150+ live listings · a quote", agentPlans), "enterprise");
assert.equal(requestedPlanId("Package request: Agent plan Discovery · 3 live listings · R 0", agentPlans), "discovery");
assert.equal(requestedPlanId("Package request: Sell 90 · 90 days · R 799", agentPlans), null, "a private package is not a plan");
assert.equal(requestedPlanId("Package request: Agent plan Platinum · 5", agentPlans), null, "unknown plan");
assert.equal(requestedPlanId(null, agentPlans), null);

// --- text input ------------------------------------------------------------------------------
assert.equal(cleanText("  hello \r\n there ", 100), "hello \n there");
assert.equal(cleanText("   ", 100), null);
assert.equal(cleanText("x".repeat(101), 100), null);
assert.equal(cleanText(5, 100), null);


// --- 4b, Users: display names and staff invitations ------------------------------------------
assert.equal(cleanDisplayName("  Thandi   Nkosi "), "Thandi Nkosi");
assert.equal(cleanDisplayName("A"), null);
assert.equal(cleanDisplayName("x".repeat(81)), null);
assert.equal(cleanDisplayName("BadName"), "BadName");
assert.equal(cleanDisplayName(42), null);
assert.deepEqual(checkInvite({ email: " New.Admin@Example.co.za ", name: "New Admin", role: "admin" }), { email: "new.admin@example.co.za", name: "New Admin", role: "admin" });
assert.match(checkInvite({ email: "not-an-email", name: "X Y", role: "admin" }).error, /e-mail/);
assert.match(checkInvite({ email: "a@b.co", name: "", role: "admin" }).error, /name/);
assert.match(checkInvite({ email: "a@b.co", name: "A B", role: "agent" }).error, /admin, moderator or developer/, "agents sign up themselves");
assert.match(checkInvite({ email: "a@b.co", name: "A B", role: "buyer" }).error, /admin, moderator or developer/);
assert.equal(checkInvite({ email: "a@b.co", name: "A B", role: "developer" }).role, "developer");


// --- 4b-2: deleting an account (decision 15) -----------------------------------------------------
for (const s of ["Published", "Under offer", "Draft", "Submitted", "Paused", "Needs changes", "Rejected"]) assert.equal(withdrawnStatus(s), "Archived", s);
for (const s of ["Archived", "Sold", "Rented"]) assert.equal(withdrawnStatus(s), null, `${s} stays`);
assert.match(deletionRefusal({ uid: "a", role: "buyer", developer: false }, "a"), /your own/);
assert.match(deletionRefusal({ uid: "a", role: "admin", developer: false }, "b"), /staff account/);
assert.match(deletionRefusal({ uid: "a", role: "moderator", developer: false }, "b"), /staff account/);
assert.match(deletionRefusal({ uid: "a", role: "agent", developer: true }, "b"), /staff account/, "a developer testing as agent is still staff");
assert.equal(deletionRefusal({ uid: "a", role: "agent", developer: false }, "b"), null);
assert.equal(deletionRefusal({ uid: "a", role: null, developer: false }, "b"), null);

// "Delete my account" (tracker 2.5): staff are deleted from the console only;
// an agency principal removes their members first; the sign-in must be recent.
assert.match(selfDeletionRefusal({ role: "developer", developer: true, agencyMembers: 0 }), /staff account/);
assert.match(selfDeletionRefusal({ role: "buyer", developer: true, agencyMembers: 0 }), /staff account/, "a developer testing as buyer is still staff");
assert.match(selfDeletionRefusal({ role: "admin", developer: false, agencyMembers: 0 }), /staff account/);
assert.match(selfDeletionRefusal({ role: "moderator", developer: false, agencyMembers: 0 }), /staff account/);
assert.match(selfDeletionRefusal({ role: "agent", developer: false, agencyMembers: 1 }), /1 member\. Remove them under Agency > Team/);
assert.match(selfDeletionRefusal({ role: "agent", developer: false, agencyMembers: 3 }), /3 members\. Remove them all/);
for (const role of ["buyer", "seller", "agent", null]) {
  assert.equal(selfDeletionRefusal({ role, developer: false, agencyMembers: 0 }), null, String(role));
}
assert.equal(SELF_DELETE_SIGN_IN_WINDOW_S, 300);
const nowMs = 1_800_000_000_000;
assert.equal(signInTooOld(nowMs / 1000 - 60, nowMs), false, "a minute ago");
assert.equal(signInTooOld(nowMs / 1000 - 300, nowMs), false, "exactly five minutes");
assert.equal(signInTooOld(nowMs / 1000 - 301, nowMs), true, "just over five minutes");
assert.equal(signInTooOld(undefined, nowMs), true, "no sign-in time");
assert.equal(signInTooOld("1800000000", nowMs), true, "not a number");
assert.equal(confirmationMatches(" Someone@Example.com ", { email: "someone@example.com", uid: "a" }), true);
assert.equal(confirmationMatches("someone@example.co", { email: "someone@example.com", uid: "a" }), false);
assert.equal(confirmationMatches("uid123", { email: null, uid: "uid123" }), true);
assert.equal(confirmationMatches(undefined, { email: "x@y.z", uid: "a" }), false);
// Every field that identifies a person on a kept record is stripped.
assert.ok(STRIP_FIELDS.inquiries.includes("contactPhone") && STRIP_FIELDS.inquiries.includes("notes"));
assert.ok(STRIP_FIELDS.applications.includes("idNumber"));
assert.ok(STRIP_FIELDS.support_requests.includes("message"));


// --- 4c: Listings -----------------------------------------------------------------------------------
assert.deepEqual(allowedActions("Submitted"), ["approve", "needsChanges", "reject"], "going live is a review decision");
assert.deepEqual(allowedActions("Published"), ["pause", "archive"]);
assert.deepEqual(allowedActions("Under offer"), ["pause", "archive"]);
for (const s of ["Paused", "Needs changes", "Draft"]) assert.deepEqual(allowedActions(s), ["archive"], s);
assert.deepEqual(allowedActions("Archived"), ["restoreDraft"]);
for (const s of ["Sold", "Rented", "", "Weird"]) assert.deepEqual(allowedActions(s), [], `${s} is left alone`);
for (const s of ["Paused", "Archived", "Draft", "Needs changes"]) assert.ok(!allowedActions(s).includes("approve"), `${s} cannot jump straight to live`);
assert.deepEqual(ACTION_STATUS, { pause: "Paused", archive: "Archived", restoreDraft: "Draft" });
assert.ok(NOTE_REQUIRED.has("reject") && NOTE_REQUIRED.has("needsChanges") && NOTE_REQUIRED.has("pause") && !NOTE_REQUIRED.has("approve"));
assert.equal(titleConfirmed("  modern   HOUSE example ", "Modern House Example"), true);
assert.equal(titleConfirmed("Modern House", "Modern House Example"), false);
assert.equal(titleConfirmed("", ""), false);
assert.equal(titleConfirmed(null, "X"), false);

// --- 4d: integrity fixes only for the safe findings, and only for a sane list of ids -----
assert.deepEqual([...FIXABLE_CHECKS], ["fingerprint-orphans", "auth-no-profile", "role-mismatch"]);
for (const c of FIXABLE_CHECKS) assert.ok(isFixableCheck(c) && INTEGRITY_FIX[c].question(2).length > 20, c);
for (const c of ["listing-owner", "profile-no-auth", "collection-owner", "enquiry-listing", "", null, 3]) assert.equal(isFixableCheck(c), false, `no fix for ${c}`);
assert.match(INTEGRITY_FIX["auth-no-profile"].question(1), /1 account /);
assert.match(INTEGRITY_FIX["fingerprint-orphans"].question(3), /3 photo fingerprints/);
assert.deepEqual(fixIds(["a", "b", "a"]), ["a", "b"], "de-duplicated");
assert.equal(fixIds([]), null);
assert.equal(fixIds("a"), null);
assert.equal(fixIds(["a", 1]), null);
assert.equal(fixIds(["users/x"]), null, "no paths");
assert.equal(fixIds([""]), null);
assert.equal(fixIds(Array.from({ length: MAX_FIX_ITEMS + 1 }, (_, i) => `id${i}`)), null);
assert.equal(fixIds(Array.from({ length: MAX_FIX_ITEMS }, (_, i) => `id${i}`)).length, MAX_FIX_ITEMS);
assert.equal(fixSummary({ fixed: 1, skipped: 0 }), "1 record fixed");
assert.equal(fixSummary({ fixed: 3, skipped: 2 }), "3 records fixed; 2 left alone (already fine or gone since the scan)");

// --- 4d: failed e-mails that may be kept and resent -------------------------------------
for (const k of NOT_RESENT) assert.equal(mayResend(k), false, `${k} carries a one-time link or is a test`);
for (const k of ["enquiry", "tenant_application", "weekly_report", "saved_search", "price_drop", "ops_alert", "support_reply", "enquiry_nudge", "agency_invite", "ffc_reminder"]) {
  assert.equal(mayResend(k), true, k);
}
assert.equal(MAIL_RETRY_DAYS, 14);
const failedAt = new Date(NOW - 13 * 86_400_000).toISOString();
assert.equal(resendExpired(failedAt, NOW), false);
assert.equal(resendExpired(new Date(NOW - 15 * 86_400_000).toISOString(), NOW), true);
assert.equal(resendExpired("not a date", NOW), true);

console.log("console part 4: all assertions passed");
