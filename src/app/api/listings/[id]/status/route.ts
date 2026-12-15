import { NextResponse } from "next/server";

import { applyOwnerMove } from "@/lib/server/listing-status";
import { saleCaller, SaleError } from "@/lib/server/sales";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/**
 * Body: { move: "submit" | "underOffer" | "backOnMarket" | "pause" | "putBack" | "withdraw", packageId?: string }.
 * S1-8 and lister console A2 and A3, see lib/listing-status.ts. "submit" is the
 * wizard's "Send for review"; a lister who pays per listing sends the package
 * they chose with it (lib/server/payments.ts choosePackage).
 */
export async function PUT(request: Request, context: Context) {
  try {
    const caller = await saleCaller(request);
    // A put back counts every listing of the owner's plan: a few moves a minute is plenty.
    if (!allowRequest(`listing-status:${caller.uid}`, 30)) {
      return NextResponse.json({ error: "Too many changes at once. Try again in a minute." }, { status: 429 });
    }
    const body = await request.json().catch(() => ({}));
    return NextResponse.json(await applyOwnerMove(caller, (await context.params).id, body));
  } catch (error) {
    if (error instanceof SaleError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[listings/status]", error);
    return NextResponse.json({ error: "The status couldn't be changed. Try again in a moment." }, { status: 500 });
  }
}
