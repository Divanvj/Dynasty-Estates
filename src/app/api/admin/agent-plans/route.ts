import { NextResponse } from "next/server";

import { agentPlans } from "@/lib/pricing";
import { AdminAuthError, requireAdminCaller } from "@/lib/server/admin-auth";
import { PlanInputError, liveCountFor, planScopeFor } from "@/lib/server/agent-plans";
import { setPlanAndPublish } from "@/lib/server/payments";
import { AdminUnavailableError, adminDb } from "@/lib/server/firebase-admin";

export const dynamic = "force-dynamic";

/**
 * Agent plans for admins (tracker 2.15). GET: every verified practitioner with
 * the plan in force and how many listings are live. POST `{ uid, planId, liveListings? }`
 * sets a plan once its invoice is paid (planId null or "discovery" ends a paid
 * plan); recorded in audit_logs.
 */

function failure(error: unknown) {
  if (error instanceof AdminAuthError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof PlanInputError) return NextResponse.json({ error: error.message }, { status: 400 });
  if (error instanceof AdminUnavailableError) return NextResponse.json({ error: "The server isn't connected to Firebase." }, { status: 503 });
  console.error("[admin/agent-plans]", error);
  return NextResponse.json({ error: "That didn't work. Try again." }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    await requireAdminCaller(request);
    const verified = await adminDb().collection("practitioners").where("status", "==", "verified").get();
    const rows = await Promise.all(
      verified.docs.map(async (d) => {
        const plan = await planScopeFor(d.id);
        return {
          uid: d.id,
          name: String(d.get("fullName") ?? ""),
          agency: (d.get("agencyName") as string | undefined) ?? null,
          plan,
          live: plan.kind === "plan" ? await liveCountFor(d.id, plan) : null,
        };
      }),
    );
    return NextResponse.json(
      { rows, plans: agentPlans.map((p) => ({ id: p.id, name: p.name, liveListings: p.liveListings })) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const caller = await requireAdminCaller(request);
    const body = (await request.json().catch(() => null)) as { uid?: unknown; planId?: unknown; liveListings?: unknown; months?: unknown } | null;
    const uid = typeof body?.uid === "string" ? body.uid : "";
    const planId = body?.planId === null ? null : typeof body?.planId === "string" ? body.planId : undefined;
    if (!uid || planId === undefined) return NextResponse.json({ error: "Send the account and a plan." }, { status: 400 });
    if (uid === caller.uid) return NextResponse.json({ error: "Another admin has to set your own plan." }, { status: 403 });
    const liveListings = typeof body?.liveListings === "number" ? body.liveListings : null;
    const months = typeof body?.months === "number" ? body.months : 1;
    const plan = await setPlanAndPublish(uid, planId, liveListings, months, caller);
    return NextResponse.json({ plan, live: plan.kind === "plan" ? await liveCountFor(uid, plan) : null });
  } catch (error) {
    return failure(error);
  }
}
