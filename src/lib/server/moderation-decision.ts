// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { approvalRefusal } from "@/lib/agent-plans";
import { auditActionForDecision, statusForDecision, type ModerationDecision } from "@/lib/moderation-decisions";

import { liveCountFor, planScopeFor } from "./agent-plans";
import { adminDb } from "./firebase-admin";

/**
 * A review decision on a submitted listing (item 1.3), shared by
 * /admin/moderation (/api/admin/moderation) and the developer console's
 * Listings (/api/console/listings), so both apply the same checks.
 *
 * The status change and its audit entry are written in one transaction, so a
 * decision is never applied without its record or recorded without being
 * applied. Nobody reviews their own listing. Going live must fit the owner's
 * plan (tracker 2.15).
 */

export class ListingDecisionError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 404 | 409,
  ) {
    super(message);
  }
}

export async function decideListing(
  listingId: string,
  decision: ModerationDecision,
  rawFeedback: string,
  caller: { uid: string; email: string | null },
): Promise<{ status: string }> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(listingId)) throw new ListingDecisionError("Send the listing and a decision.", 400);
  const feedback = rawFeedback.trim().slice(0, 2000);
  if (decision !== "Approved" && !feedback) throw new ListingDecisionError("Tell the seller what to change. They see this note.", 400);

  const db = adminDb();
  const listingRef = db.doc(`properties/${listingId}`);
  const targetStatus = statusForDecision(decision);

  // Counting reads every listing of the owner (or their agency), more than a
  // transaction should hold, so the plan is checked just before it.
  if (targetStatus === "Published") {
    const ownerId = (await listingRef.get()).get("ownerId");
    if (typeof ownerId === "string" && ownerId) {
      const plan = await planScopeFor(ownerId);
      const refusal = approvalRefusal(plan, await liveCountFor(ownerId, plan, listingId));
      if (refusal) throw new ListingDecisionError(refusal, 409);
    }
  }

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(listingRef);
    if (!snap.exists) throw new ListingDecisionError("That listing no longer exists.", 404);
    const status = String(snap.get("status") ?? "");
    if (status !== "Submitted") {
      throw new ListingDecisionError(`This listing is no longer waiting for review (it is ${status || "without a status"}). Refresh the list.`, 409);
    }
    if (snap.get("ownerId") === caller.uid) {
      throw new ListingDecisionError("Someone else has to review your own listing.", 403);
    }
    tx.update(listingRef, {
      status: targetStatus,
      moderationFeedback: feedback,
      moderatedBy: caller.uid,
      moderatedAt: FieldValue.serverTimestamp(),
      // A paused listing that was edited reaches review still carrying the
      // pause (the browser can't remove it); a decision ends it.
      pausedBy: FieldValue.delete(),
      pausedAt: FieldValue.delete(),
      pausedFrom: FieldValue.delete(),
      // Rejected: shown to the lister as "Not approved", never as withdrawn.
      ...(decision === "Rejected" ? { archivedReason: "rejected" } : {}),
      // Stamped on the move to Published so structured data can emit a real
      // datePosted and the listing's history has a first-published date.
      ...(targetStatus === "Published" ? { publishedAt: FieldValue.serverTimestamp() } : {}),
    });
    tx.create(db.collection("audit_logs").doc(), {
      actorId: caller.uid,
      actorEmail: caller.email ?? "unknown",
      action: auditActionForDecision(decision),
      resource: `properties/${listingId}`,
      details: `Decision: ${decision}. Feedback: ${feedback || "None"}`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { status: targetStatus };
}
