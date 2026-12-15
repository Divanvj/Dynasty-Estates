import type { AgentPlan } from "./pricing";

/**
 * Agent plan limits (tracker 2.15). Pure, tested in CI
 * (tests/agent-plans.test.mjs); the server (src/lib/server/agent-plans.ts)
 * gathers the facts and the moderation route asks `approvalRefusal` before a
 * listing goes live.
 *
 * - Developers, admins and moderators are not plan-limited.
 * - Private sellers and landlords are not on a plan: they pay per listing.
 * - A verified practitioner with no plan of their own is on Discovery (free).
 * - An admin sets a plan (`agent_plans/{uid}`) once its invoice is paid.
 * - An agency member without a plan of their own shares the principal's plan,
 *   and the limit counts the whole agency's live listings.
 */

/** Statuses that count towards a plan: what buyers see in search. Drafts, paused, sold and let do not. */
export const LIVE_STATUSES = ["Published", "Under offer"] as const;

export function isLive(status: string): boolean {
  return (LIVE_STATUSES as readonly string[]).includes(status);
}

/** `agent_plans/{uid}`, written only by the server. */
export type PlanRecord = {
  planId: string;
  status: "active" | "ended";
  /** Enterprise only: the listing count agreed in the contract. */
  liveListings?: number | null;
};

export type PlanOwner = {
  developer: boolean;
  /** The account's role claim. */
  role: string | null;
  verifiedPractitioner: boolean;
};

export type PlanScope =
  | { kind: "unlimited" }
  | { kind: "private" }
  | { kind: "unverified" }
  | {
      kind: "plan";
      planId: string;
      name: string;
      /** Live listings allowed; null means no limit (Enterprise without a number). */
      limit: number | null;
      /** "agency": counts the principal's and every member's live listings. */
      scope: "own" | "agency";
      principalUid?: string;
    };

export const DEFAULT_PLAN_ID = "discovery";

function usable(record: PlanRecord | null | undefined, plans: readonly AgentPlan[]): AgentPlan | null {
  if (!record || record.status !== "active") return null;
  return plans.find((p) => p.id === record.planId) ?? null;
}

function limitOf(plan: AgentPlan, record: PlanRecord | null): number | null {
  if (plan.liveListings !== null) return plan.liveListings;
  const custom = record?.liveListings;
  return typeof custom === "number" && custom > 0 ? Math.floor(custom) : null;
}

export function resolvePlan(
  owner: PlanOwner,
  own: PlanRecord | null,
  agency: { principalUid: string; plan: PlanRecord | null } | null,
  plans: readonly AgentPlan[],
): PlanScope {
  if (owner.developer || owner.role === "admin" || owner.role === "moderator" || owner.role === "developer") {
    return { kind: "unlimited" };
  }
  if (owner.role !== "agent" && !owner.verifiedPractitioner) return { kind: "private" };
  if (!owner.verifiedPractitioner) return { kind: "unverified" };

  const ownPlan = usable(own, plans);
  if (ownPlan) return { kind: "plan", planId: ownPlan.id, name: ownPlan.name, limit: limitOf(ownPlan, own), scope: "own" };

  const agencyPlan = usable(agency?.plan, plans);
  if (agency && agencyPlan) {
    return {
      kind: "plan",
      planId: agencyPlan.id,
      name: agencyPlan.name,
      limit: limitOf(agencyPlan, agency.plan),
      scope: "agency",
      principalUid: agency.principalUid,
    };
  }

  const fallback = plans.find((p) => p.id === DEFAULT_PLAN_ID);
  if (!fallback) return { kind: "unlimited" };
  return { kind: "plan", planId: fallback.id, name: fallback.name, limit: fallback.liveListings, scope: "own" };
}

/**
 * The same check as approvalRefusal, in the lister's own words, for putting
 * their paused listing back on the market (lister console A2).
 */
export function putBackRefusal(plan: PlanScope, liveCount: number): string | null {
  if (plan.kind === "unverified") {
    return "Your PPRA registration hasn't been checked yet, so the listing can't go live until it is.";
  }
  if (plan.kind !== "plan" || plan.limit === null || liveCount < plan.limit) return null;
  const whose = plan.scope === "agency" ? `Your agency's ${plan.name} plan` : `Your ${plan.name} plan`;
  return `${whose} allows ${plan.limit} live listings and ${liveCount} are live. Pause or withdraw one first, or move to a bigger plan.`;
}

/** Why a listing may not go live under this plan, or null when it may. `liveCount` excludes the listing itself. */
export function approvalRefusal(plan: PlanScope, liveCount: number): string | null {
  if (plan.kind === "unverified") {
    return "This agent's PPRA registration hasn't been checked yet. Verify it in /admin/agents first.";
  }
  if (plan.kind !== "plan" || plan.limit === null || liveCount < plan.limit) return null;
  const whose = plan.scope === "agency" ? `The agency's ${plan.name} plan` : `This agent's ${plan.name} plan`;
  return `${whose} allows ${plan.limit} live listings and ${liveCount} are live. Ask them to pause or archive one, or move them to a bigger plan in /admin/agents, then approve.`;
}
