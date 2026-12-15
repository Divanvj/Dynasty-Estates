import { NextResponse } from "next/server";

import { copyListing } from "@/lib/server/listing-copy";
import { saleCaller, SaleError } from "@/lib/server/sales";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Copy as new listing (lister console A2): a new draft of the caller's own listing. Returns { id } (201). */
export async function POST(request: Request, context: Context) {
  try {
    const caller = await saleCaller(request);
    // Each copy duplicates files in Storage: a handful a minute is plenty.
    if (!allowRequest(`listing-copy:${caller.uid}`, 10)) {
      return NextResponse.json({ error: "Too many copies at once. Try again in a minute." }, { status: 429 });
    }
    return NextResponse.json(await copyListing(caller, (await context.params).id), { status: 201 });
  } catch (error) {
    if (error instanceof SaleError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[listings/copy]", error);
    return NextResponse.json({ error: "The listing couldn't be copied. Try again in a moment." }, { status: 500 });
  }
}
