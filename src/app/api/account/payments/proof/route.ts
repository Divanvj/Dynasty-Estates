import { NextResponse } from "next/server";

import { attachProof } from "@/lib/server/payment-proof";
import { PaymentError } from "@/lib/server/payments";
import { saleCaller, SaleError } from "@/lib/server/sales";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

/**
 * Proof of payment (lister console A3). POST `{ kind: "package" | "plan", id,
 * path, name }` with `Authorization: Bearer <ID token>`, after uploading the
 * file to `payments/<uid>/` (src/lib/payment-proof.ts). Attaches it to the
 * caller's package or plan, and the admins are e-mailed to check it.
 */
export async function POST(request: Request) {
  try {
    const caller = await saleCaller(request);
    if (!allowRequest(`payment-proof:${caller.uid}`, 10)) {
      return NextResponse.json({ error: "Too many files at once. Try again in a minute." }, { status: 429 });
    }
    const body = (await request.json().catch(() => null)) as { kind?: unknown; id?: unknown; path?: unknown; name?: unknown } | null;
    const result = await attachProof(body?.kind, body?.id, body?.path, body?.name, caller);
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SaleError || error instanceof PaymentError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[account/payments/proof]", error);
    return NextResponse.json({ error: "The proof of payment couldn't be sent. Try again in a moment." }, { status: 500 });
  }
}
