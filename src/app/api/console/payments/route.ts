import { NextResponse } from "next/server";

import { consoleRoute } from "@/lib/server/console-auth";
import { actOnPayment, listPayments, PaymentActionError, type PaymentAction } from "@/lib/server/console-payments";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/**
 * Payments (lister console A3). GET: every private listing's package and every
 * billed agent plan, open bills first. POST `{ kind: "package" | "plan", id,
 * action }`: one of the actions in src/lib/server/console-payments.ts.
 */
export const GET = consoleRoute(async () => NextResponse.json(await listPayments(), NO_STORE));

export const POST = consoleRoute(async (request, caller) => {
  const body = (await request.json().catch(() => null)) as { kind?: unknown; id?: unknown; action?: unknown } | null;
  try {
    const note = await actOnPayment(body?.kind, body?.id, (body?.action ?? null) as PaymentAction, caller);
    return NextResponse.json({ ok: true, note }, NO_STORE);
  } catch (error) {
    if (error instanceof PaymentActionError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
});
