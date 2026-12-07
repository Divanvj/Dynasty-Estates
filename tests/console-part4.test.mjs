// Console part 4 (management): enquiry rules. Run: node tests/console-part4.test.mjs
import assert from "node:assert/strict";

import { agentPlans } from "../src/lib/pricing.ts";
import { checkInvite, cleanDisplayName } from "../src/lib/console-users.ts";
import { NUDGE_GAP_MS, cleanText, maskIdNumber, nudgeAllowed, requestedPlanId, stagePatch } from "../src/lib/console-enquiries.ts";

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

console.log("console part 4: all assertions passed");
