import { NextResponse } from "next/server";

import { chooseOwnPackage, PaymentError } from "@/lib/server/payments";
import { saleCaller, SaleError } from "@/lib/server/sales";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

/**
 * A lister chooses the package for a listing that has none yet (lister
 * console A3). POST `{ listingId, packageId }` with `Authorization: Bearer
 * <ID token>`. The bill starts as "not paid"; the listing goes live once it
 * is approved and paid for.
 */
export async function POST(request: Request) {
  try {
    const caller = await saleCaller(request);
    if (!allowRequest(`payment-package:${caller.uid}`, 10)) {
      return NextResponse.json({ error: "Too many changes at once. Try again in a minute." }, { status: 429 });
    }
    const body = (await request.json().catch(() => null)) as { listingId?: unknown; packageId?: unknown } | null;
    await chooseOwnPackage(body?.listingId, body?.packageId, caller);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SaleError || error instanceof PaymentError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[account/payments/package]", error);
    return NextResponse.json({ error: "The package couldn't be saved. Try again in a moment." }, { status: 500 });
  }
}
