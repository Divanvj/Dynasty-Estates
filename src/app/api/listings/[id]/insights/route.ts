import { NextResponse } from "next/server";

import { LISTING_ID_PATTERN } from "@/lib/listing-stats";
import { DemandError, listingDemand } from "@/lib/server/listing-demand";
import { saleCaller, SaleError } from "@/lib/server/sales";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/**
 * GET: "Buyers looking for a home like yours" for one of the caller's own
 * listings (tracker 2.22): counts of matching saved searches, saves, and who a
 * 5% price cut would reach. Counts only, never who (lib/listing-demand.ts).
 */
export async function GET(request: Request, context: Context) {
  try {
    const caller = await saleCaller(request);
    const id = (await context.params).id;
    if (!LISTING_ID_PATTERN.test(id)) return NextResponse.json({ error: "No such listing." }, { status: 404 });
    if (!allowRequest(`listing-insights:${caller.uid}`, 30)) {
      return NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
    }
    return NextResponse.json({ demand: await listingDemand(caller, id) });
  } catch (error) {
    if (error instanceof SaleError || error instanceof DemandError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[listings/insights]", error);
    return NextResponse.json({ error: "These figures couldn't be worked out. Try again in a moment." }, { status: 500 });
  }
}
