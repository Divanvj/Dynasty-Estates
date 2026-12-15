import type { WaitingFor } from "./listing-labels";
import type { ListingLifecycleStatus } from "./types/domain";

/**
 * What a moderator can decide about a submitted listing, and what each decision
 * does. Shared by the moderation page and /api/admin/moderation, which applies
 * the decision with the Admin SDK (item 1.3); no Firebase imports, so both the
 * browser and the server can use it.
 */
export type ModerationDecision = "Approved" | "Needs changes" | "Rejected";

export const MODERATION_DECISIONS: readonly ModerationDecision[] = ["Approved", "Needs changes", "Rejected"];

/**
 * Approving a listing publishes it when a plan or package covers it. When
 * nothing covers it yet, the server keeps it "Approved" with `waitingFor`
 * (lister console A3, moderation-decision.ts) and says so: approvalMessage.
 */
export function statusForDecision(decision: ModerationDecision): ListingLifecycleStatus {
  switch (decision) {
    case "Approved":
      return "Published";
    case "Needs changes":
      return "Needs changes";
    case "Rejected":
      return "Archived";
  }
}

/** What the moderator is told once a listing is approved. */
export function approvalMessage(waitingFor: WaitingFor | null | undefined): string {
  if (waitingFor === "payment") return "Approved: it goes live once it's paid for.";
  if (waitingFor === "room") return "Approved: it goes live once their plan has room.";
  return "Approved: the listing is live.";
}

/** The audit-trail action for a decision: "moderation.approved", "moderation.needs_changes", … */
export function auditActionForDecision(decision: ModerationDecision): string {
  return `moderation.${decision.toLowerCase().replace(" ", "_")}`;
}
