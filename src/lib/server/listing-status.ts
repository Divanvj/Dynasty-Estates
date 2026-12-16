// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { putBackRefusal } from "@/lib/agent-plans";
import { asPausedBy } from "@/lib/listing-labels";
import { listingScore, scoreInputFromDoc } from "@/lib/listing-score";
import { isOwnerMove, missingEssentials, planOwnerMove, type OwnerListingState, type OwnerMove } from "@/lib/listing-status";
import type { ListingLifecycleStatus } from "@/lib/types/domain";

import { liveCountFor, planScopeFor } from "./agent-plans";
import { adminDb } from "./firebase-admin";
import { choosePackage, PaymentError, publishCoveredAfter, readPackage } from "./payments";
import { type Caller, ownListing, SaleError } from "./sales";

/**
 * S1-8 and lister console A2: one of the caller's own status moves (send for
 * review, under offer and back, pause, put back, withdraw), planned by
 * lib/listing-status.ts.
 * See there for why the move is made here instead of by a browser write.
 * Errors reuse SaleError so the route reports them as /api/listings/[id]/sale
 * does. Nobody is e-mailed (design 6.7).
 */

const FORBIDDEN = "Only the listing's agent or seller can change its status.";

function wantedMove(body: unknown): OwnerMove {
  const move = (body as { move?: unknown } | null)?.move;
  if (!isOwnerMove(move)) throw new SaleError("Choose what to do with the listing.", 400);
  return move;
}

function stateOf(data: FirebaseFirestore.DocumentData | undefined): OwnerListingState {
  return {
    status: String(data?.status ?? ""),
    pausedBy: asPausedBy(data?.pausedBy),
    pausedAt: typeof data?.pausedAt === "string" ? data.pausedAt : null,
    pausedFrom: data?.pausedFrom === "Published" || data?.pausedFrom === "Under offer" ? data.pausedFrom : null,
  };
}

/**
 * Already done: two portals open at once, or a double tap, should not read as
 * a failure, nor file a second audit entry. Put back is left out: once it has
 * happened the listing no longer shows that it was paused.
 */
function alreadyDone(move: OwnerMove, data: FirebaseFirestore.DocumentData | undefined): boolean {
  const status = data?.status;
  switch (move) {
    case "submit":
      return false;
    case "underOffer":
      return status === "Under offer";
    case "backOnMarket":
      return status === "Published";
    case "pause":
      return status === "Paused" && data?.pausedBy === "owner";
    case "withdraw":
      return status === "Archived" && data?.archivedReason === "withdrawn";
    default:
      return false;
  }
}

const DETAILS: Record<string, string> = {
  "listing.submit": "Sent for review by the lister.",
  "listing.underOffer": "Marked under offer from the portal; the listing stays in search.",
  "listing.backOnMarket": "Put back on the market from the portal.",
  "listing.pause": "Paused by the lister: out of search, not counted towards the plan.",
  "listing.putBack": "Put back on the market by the lister within 30 days of pausing it.",
  "listing.putBackForReview": "Put back by the lister more than 30 days after pausing it: sent for review.",
  "listing.withdraw": "Withdrawn by the lister.",
};

/**
 * Send for review (lister console A3): the essentials are there, and a lister
 * who pays per listing (a private seller, or an agent awaiting verification)
 * has chosen its package. Review and payment then run side by side; the
 * listing goes live once both are done.
 */
async function readyForReview(caller: Caller, listingId: string, listing: FirebaseFirestore.DocumentData, body: unknown): Promise<void> {
  const missing = missingEssentials(listing);
  if (missing.length > 0) throw new SaleError(`Still needed: ${missing.join(", ")}.`, 409);
  const ownerId = String(listing.ownerId ?? "");
  const scope = await planScopeFor(ownerId);
  if (scope.kind !== "private" && scope.kind !== "unverified") return;
  const packageId = (body as { packageId?: unknown } | null)?.packageId;
  if (typeof packageId === "string" && packageId) {
    try {
      await choosePackage(listingId, packageId, caller);
    } catch (error) {
      if (error instanceof PaymentError) throw new SaleError(error.message, error.status === 404 ? 404 : error.status === 409 ? 409 : 400);
      throw error;
    }
    return;
  }
  if (!(await readPackage(listingId))?.item) throw new SaleError("Choose a package to send it for review.", 400);
}

export async function applyOwnerMove(caller: Caller, listingId: string, body: unknown): Promise<{ status: ListingLifecycleStatus }> {
  const result = await applyMove(caller, listingId, body);
  // A pause or a withdrawal frees room on the owner's plan: a listing waiting for it goes live now.
  if (result.freedRoom) await publishCoveredAfter(result.ownerId, caller);
  return { status: result.status };
}

async function applyMove(
  caller: Caller,
  listingId: string,
  body: unknown,
): Promise<{ status: ListingLifecycleStatus; freedRoom: boolean; ownerId: string }> {
  const move = wantedMove(body);
  const { ref, data: first } = await ownListing(caller, listingId, FORBIDDEN);
  const ownerId = String(first.ownerId ?? "");
  if (alreadyDone(move, first)) return { status: first.status as ListingLifecycleStatus, freedRoom: false, ownerId };
  const now = new Date().toISOString();

  // Going live must fit the owner's plan. Counting reads every listing of the
  // owner (or their agency), more than a transaction should hold, so it is
  // checked just before, as a moderator's approval is (moderation-decision.ts).
  const firstPlan = planOwnerMove(stateOf(first), move, now);
  if (move === "submit" && firstPlan.ok) await readyForReview(caller, listingId, first, body);
  if (firstPlan.ok && firstPlan.checkPlan) {
    const plan = await planScopeFor(ownerId);
    const refusal = putBackRefusal(plan, await liveCountFor(ownerId, plan, listingId));
    if (refusal) throw new SaleError(refusal, 409);
  }

  const db = adminDb();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SaleError("This listing no longer exists.", 404);
    const data = snap.data();
    // A second tap that raced the first finds it done: the same quiet success.
    if (alreadyDone(move, data)) return { status: data?.status as ListingLifecycleStatus, freedRoom: false, ownerId };
    const plan = planOwnerMove(stateOf(data), move, now);
    if (!plan.ok) throw new SaleError(plan.message, 409);
    // The plan was checked for the listing as it was a moment ago; if it changed
    // in between, the check no longer holds.
    if (plan.checkPlan && !(firstPlan.ok && firstPlan.checkPlan)) {
      throw new SaleError("This listing's status changed since the page loaded. Refresh it.", 409);
    }
    const from = String(data?.status ?? "");
    tx.update(ref, {
      status: plan.status,
      ...plan.set,
      ...Object.fromEntries(plan.clear.map((field) => [field, FieldValue.delete()])),
      // A fresh submission is reviewed on its own merits, not against old notes.
      // Its score is worked out here: the browser may not write it (item 2.7).
      ...(move === "submit"
        ? { moderationFeedback: FieldValue.delete(), qualityScore: listingScore(scoreInputFromDoc(data ?? {}, new Date(now))).score }
        : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(db.collection("audit_logs").doc(), {
      actorId: caller.uid,
      actorEmail: caller.email ?? "unknown",
      action: plan.action,
      resource: `properties/${listingId}`,
      details: `${from} → ${plan.status}. ${DETAILS[plan.action] ?? ""}`.trim(),
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: plan.status, freedRoom: (move === "pause" || move === "withdraw") && (from === "Published" || from === "Under offer"), ownerId };
  });
}
