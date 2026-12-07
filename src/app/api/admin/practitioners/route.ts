import { NextResponse } from "next/server";

import { AdminAuthError, requireAdminCaller } from "@/lib/server/admin-auth";
import { AdminUnavailableError } from "@/lib/server/firebase-admin";
import { PractitionerDecisionError, decidePractitioner } from "@/lib/server/practitioner-decision";

export const dynamic = "force-dynamic";

/**
 * An admin's decision on a practitioner application (PLAN.md Phase F, F3).
 * Body `{ uid, decision: "verify" | "reject", note? }`. The checks and the
 * audit entry are in src/lib/server/practitioner-decision.ts, shared with the
 * developer console's Enquiries.
 */

type Body = { uid?: unknown; decision?: unknown; note?: unknown };

export async function POST(request: Request) {
  try {
    const caller = await requireAdminCaller(request);
    const body = (await request.json().catch(() => null)) as Body | null;
    const uid = typeof body?.uid === "string" ? body.uid : "";
    const decision = body?.decision === "verify" || body?.decision === "reject" ? body.decision : null;
    if (!decision) return NextResponse.json({ error: "Send the account and a decision (verify or reject)." }, { status: 400 });
    const result = await decidePractitioner(uid, decision, typeof body?.note === "string" ? body.note : "", caller);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof AdminAuthError || error instanceof PractitionerDecisionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof AdminUnavailableError) {
      return NextResponse.json({ error: "The server isn't connected to Firebase yet." }, { status: 503 });
    }
    console.error("[admin/practitioners] decision failed", error);
    return NextResponse.json({ error: "The decision wasn't saved. Try again." }, { status: 500 });
  }
}
