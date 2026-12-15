// Tracker 2.15: agent plan limits. Run: node tests/agent-plans.test.mjs
// (Node 24 strips the TypeScript types.)
import assert from "node:assert/strict";

import { agentPlans } from "../src/lib/pricing.ts";
import { LIVE_STATUSES, approvalRefusal, isLive, putBackRefusal, resolvePlan } from "../src/lib/agent-plans.ts";

const verifiedAgent = { developer: false, role: "agent", verifiedPractitioner: true };
const active = (planId, extra = {}) => ({ planId, status: "active", ...extra });

// --- who is not plan-limited --------------------------------------------------------
assert.equal(resolvePlan({ developer: true, role: "agent", verifiedPractitioner: false }, null, null, agentPlans).kind, "unlimited", "developers test freely");
assert.equal(resolvePlan({ developer: false, role: "admin", verifiedPractitioner: false }, null, null, agentPlans).kind, "unlimited");
assert.equal(resolvePlan({ developer: false, role: "moderator", verifiedPractitioner: false }, null, null, agentPlans).kind, "unlimited");
assert.equal(resolvePlan({ developer: false, role: "seller", verifiedPractitioner: false }, null, null, agentPlans).kind, "private", "private sellers pay per listing");
assert.equal(resolvePlan({ developer: false, role: "buyer", verifiedPractitioner: false }, null, null, agentPlans).kind, "private");
assert.equal(resolvePlan({ developer: false, role: "agent", verifiedPractitioner: false }, null, null, agentPlans).kind, "unverified");

// --- a verified agent with no plan is on Discovery (3 live listings) --------------------
const discovery = resolvePlan(verifiedAgent, null, null, agentPlans);
assert.equal(discovery.kind, "plan");
assert.equal(discovery.planId, "discovery");
assert.equal(discovery.limit, 3);
assert.equal(discovery.scope, "own");

// --- an admin-set plan wins; an ended one does not count ---------------------------------
assert.equal(resolvePlan(verifiedAgent, active("solo"), null, agentPlans).limit, 10);
assert.equal(resolvePlan(verifiedAgent, { planId: "solo", status: "ended" }, null, agentPlans).planId, "discovery");
assert.equal(resolvePlan(verifiedAgent, active("no-such-plan"), null, agentPlans).planId, "discovery", "an unknown plan id falls back");
// Enterprise is agreed per contract: its own number, or no limit when none is set.
assert.equal(resolvePlan(verifiedAgent, active("enterprise", { liveListings: 400 }), null, agentPlans).limit, 400);
assert.equal(resolvePlan(verifiedAgent, active("enterprise"), null, agentPlans).limit, null);
// A custom number on a listed plan is ignored: the published plan sets it.
assert.equal(resolvePlan(verifiedAgent, active("starter", { liveListings: 99 }), null, agentPlans).limit, 5);

// --- agency members share the principal's plan ---------------------------------------------
const agency = { principalUid: "p1", plan: active("agency") };
const member = resolvePlan(verifiedAgent, null, agency, agentPlans);
assert.equal(member.planId, "agency");
assert.equal(member.limit, 60);
assert.equal(member.scope, "agency");
assert.equal(member.principalUid, "p1");
assert.equal(resolvePlan(verifiedAgent, active("team"), agency, agentPlans).scope, "own", "a member's own plan comes first");
assert.equal(resolvePlan(verifiedAgent, null, { principalUid: "p1", plan: null }, agentPlans).planId, "discovery", "a principal without a plan: own Discovery");
assert.equal(resolvePlan(verifiedAgent, null, { principalUid: "p1", plan: { planId: "agency", status: "ended" } }, agentPlans).planId, "discovery");

// --- the approval check -----------------------------------------------------------------------
assert.equal(approvalRefusal(discovery, 2), null, "room for a third");
assert.match(approvalRefusal(discovery, 3), /Discovery.*3 live listings.*3 are live/);
assert.match(approvalRefusal(member, 60), /agency's Agency plan/);
assert.equal(approvalRefusal(resolvePlan(verifiedAgent, active("enterprise"), null, agentPlans), 10_000), null, "no limit set");
assert.equal(approvalRefusal({ kind: "unlimited" }, 999), null);
assert.equal(approvalRefusal({ kind: "private" }, 999), null);
assert.match(approvalRefusal({ kind: "unverified" }, 0), /PPRA/);

// --- putting a paused listing back: the same limit, in the lister's own words ----------------
assert.equal(putBackRefusal(discovery, 2), null, "room for a third");
assert.match(putBackRefusal(discovery, 3), /^Your Discovery plan allows 3 live listings and 3 are live\. Pause or withdraw one first/);
assert.doesNotMatch(putBackRefusal(discovery, 3), /admin|approve|Ask them/);
assert.match(putBackRefusal(member, 60), /^Your agency's Agency plan/);
assert.equal(putBackRefusal({ kind: "unlimited" }, 999), null);
assert.equal(putBackRefusal({ kind: "private" }, 999), null);
assert.match(putBackRefusal({ kind: "unverified" }, 0), /PPRA registration/);

// --- live statuses: what counts towards a plan ---------------------------------------------
assert.deepEqual([...LIVE_STATUSES], ["Published", "Under offer"]);
for (const s of ["Published", "Under offer"]) assert.equal(isLive(s), true, s);
for (const s of ["Draft", "Submitted", "Paused", "Archived", "Sold", "Rented", "Rejected", "Needs changes", ""]) assert.equal(isLive(s), false, s);

console.log("agent plans: all assertions passed");
