import { NextResponse } from "next/server";

import { MODERATION_DECISIONS, type ModerationDecision } from "@/lib/moderation-decisions";
import { AdminAuthError, requireModeratorCaller } from "@/lib/server/admin-auth";
import { AdminUnavailableError } from "@/lib/server/firebase-admin";
import { ListingDecisionError, decideListing } from "@/lib/server/moderation-decision";

export const dynamic = "force-dynamic";

/**
 * A moderator's decision on a submitted listing (/admin/moderation, item 1.3).
 * Body `{ listingId, decision: "Approved" | "Needs changes" | "Rejected", feedback }`.
 * The checks (own listing, still waiting, the owner's plan) and the
 * transaction are in src/lib/server/moderation-decision.ts, shared with the
 * developer console's Listings.
 */

type Body = { listingId?: unknown; decision?: unknown; feedback?: unknown };

export async function POST(request: Request) {
  try {
    const caller = await requireModeratorCaller(request);
    const body = (await request.json().catch(() => null)) as Body | null;
    const listingId = typeof body?.listingId === "string" ? body.listingId : "";
    const decision = MODERATION_DECISIONS.includes(body?.decision as ModerationDecision) ? (body?.decision as ModerationDecision) : null;
    if (!listingId || !decision) {
      return NextResponse.json({ error: "Send the listing and a decision (Approved, Needs changes or Rejected)." }, { status: 400 });
    }
    const result = await decideListing(listingId, decision, typeof body?.feedback === "string" ? body.feedback : "", caller);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ListingDecisionError || error instanceof AdminAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof AdminUnavailableError) {
      return NextResponse.json({ error: "The server isn’t connected to Firebase." }, { status: 503 });
    }
    console.error("[admin/moderation]", error);
    return NextResponse.json({ error: "The decision couldn’t be saved. Try again." }, { status: 500 });
  }
}
