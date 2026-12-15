// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import type { WaitingFor } from "@/lib/listing-labels";
import { auditActionForDecision, statusForDecision, type ModerationDecision } from "@/lib/moderation-decisions";
import { asCoverRecord, startCover } from "@/lib/payments";

import { adminDb } from "./firebase-admin";
import { listingCover, PACKAGES } from "./payments";

/**
 * A review decision on a submitted listing (item 1.3), shared by
 * /admin/moderation (/api/admin/moderation) and the developer console's
 * Listings (/api/console/listings), so both apply the same checks.
 *
 * The status change and its audit entry are written in one transaction, so a
 * decision is never applied without its record or recorded without being
 * applied. Nobody reviews their own listing.
 *
 * An approved listing goes live only when a plan or package covers it
 * (lister console A3): otherwise it waits as Approved, with `waitingFor`
 * saying whether for payment or for room on the agent's plan, and
 * publishCovered (payments.ts) puts it live once it is covered.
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
): Promise<{ status: string; waitingFor: WaitingFor | null }> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(listingId)) throw new ListingDecisionError("Send the listing and a decision.", 400);
  const feedback = rawFeedback.trim().slice(0, 2000);
  if (decision !== "Approved" && !feedback) throw new ListingDecisionError("Tell the seller what to change. They see this note.", 400);

  const db = adminDb();
  const listingRef = db.doc(`properties/${listingId}`);
  // Counting reads every listing of the owner (or their agency), more than a
  // transaction should hold, so cover is checked just before it. If two
  // approvals race past the plan's room, nothing is lost: the next
  // publishCovered settles the order.
  let waitingFor: WaitingFor | null = null;
  if (decision === "Approved") {
    const before = await listingRef.get();
    if (!before.exists) throw new ListingDecisionError("That listing no longer exists.", 404);
    const ownerId = before.get("ownerId");
    if (typeof ownerId !== "string" || !ownerId) throw new ListingDecisionError("This listing has no owner, so it can't go live. Archive it instead.", 409);
    waitingFor = (await listingCover({ id: listingId, ownerId })).waitingFor;
  }
  const targetStatus = decision === "Approved" && waitingFor ? "Approved" : statusForDecision(decision);
  const pkgRef = db.doc(`${PACKAGES}/${listingId}`);

  await db.runTransaction(async (tx) => {
    const [snap, pkgSnap] = await Promise.all([tx.get(listingRef), targetStatus === "Published" ? tx.get(pkgRef) : Promise.resolve(null)]);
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
      waitingFor: waitingFor ?? FieldValue.delete(),
      // Stamped on the move to Published so structured data can emit a real
      // datePosted and the listing's history has a first-published date.
      ...(targetStatus === "Published" ? { publishedAt: FieldValue.serverTimestamp() } : {}),
    });
    // A package's days start on its first day live.
    if (pkgSnap?.exists) {
      const record = asCoverRecord(pkgSnap.data() ?? {});
      const started = startCover(record, new Date().toISOString());
      if (started !== record) tx.update(pkgRef, { startsAt: started.startsAt, endsAt: started.endsAt, updatedAt: FieldValue.serverTimestamp() });
    }
    tx.create(db.collection("audit_logs").doc(), {
      actorId: caller.uid,
      actorEmail: caller.email ?? "unknown",
      action: auditActionForDecision(decision),
      resource: `properties/${listingId}`,
      details: `Decision: ${decision}.${waitingFor ? ` Waiting for ${waitingFor === "room" ? "room on the plan" : "payment"}.` : ""} Feedback: ${feedback || "None"}`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { status: targetStatus, waitingFor };
}
