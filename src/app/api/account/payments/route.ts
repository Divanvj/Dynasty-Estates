import { NextResponse } from "next/server";

import { accountPayments } from "@/lib/server/payments";
import { saleCaller, SaleError } from "@/lib/server/sales";

export const dynamic = "force-dynamic";

/**
 * The caller's own payments (lister console A3): their agent plan, with its
 * room and bill, and every private listing's package, each with its status in
 * plain words. GET with `Authorization: Bearer <ID token>`.
 */
export async function GET(request: Request) {
  try {
    const caller = await saleCaller(request);
    return NextResponse.json(await accountPayments(caller.uid), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SaleError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[account/payments]", error);
    return NextResponse.json({ error: "Your payments couldn't be loaded. Try again in a moment." }, { status: 500 });
  }
}
