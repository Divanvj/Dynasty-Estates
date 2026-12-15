import { NextResponse } from "next/server";

import { LISTING_ID_PATTERN } from "@/lib/listing-stats";
import { liveCountFor, planScopeFor } from "@/lib/server/agent-plans";
import { packageViewFor } from "@/lib/server/payments";
import { AdminUnavailableError, adminApp, adminAuth } from "@/lib/server/firebase-admin";

export const dynamic = "force-dynamic";

/**
 * The caller's own plan and how many of its listings are live (tracker 2.15),
 * for the agent dashboard, and for the listing wizard (lister console A3):
 * whether the caller pays per listing (`needsPackage`) and, with
 * `?listingId=`, that listing's package if it is the caller's.
 * GET with `Authorization: Bearer <ID token>`.
 */
export async function GET(request: Request) {
  if (!adminApp()) return NextResponse.json({ error: "The server isn't connected to Firebase." }, { status: 503 });
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return NextResponse.json({ error: "Sign in to see your plan." }, { status: 401 });
  let uid: string;
  try {
    uid = (await adminAuth().verifyIdToken(token, true)).uid;
  } catch (error) {
    if (error instanceof AdminUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 });
    return NextResponse.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  }
  const plan = await planScopeFor(uid);
  const listingId = new URL(request.url).searchParams.get("listingId") ?? "";
  const pkg = LISTING_ID_PATTERN.test(listingId) ? await packageViewFor(listingId, uid) : null;
  return NextResponse.json(
    {
      plan,
      live: plan.kind === "plan" ? await liveCountFor(uid, plan) : null,
      needsPackage: plan.kind === "private" || plan.kind === "unverified",
      package: pkg,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
