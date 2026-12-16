import { NextResponse } from "next/server";

import { sendAgentEnquiry } from "@/lib/server/agent-directory";
import { NotifyError, signedInCaller } from "@/lib/server/notify";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

/**
 * A message to an agent from the agent directory (tracker 2.2). POST
 * `{ slug, notes }` with `Authorization: Bearer <ID token>`. It lands in the
 * agent's enquiries and the agent is e-mailed.
 */
export async function POST(request: Request) {
  try {
    const caller = await signedInCaller(request);
    if (!allowRequest(`agent-enquiry:${caller.uid}`, 5)) {
      return NextResponse.json({ error: "Too many messages at once. Try again in a minute." }, { status: 429 });
    }
    const body = (await request.json().catch(() => null)) as { slug?: unknown; notes?: unknown } | null;
    const result = await sendAgentEnquiry(caller, body?.slug, body?.notes);
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof NotifyError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[agents/enquiry]", error);
    return NextResponse.json({ error: "Your message couldn't be sent. Try again in a moment." }, { status: 500 });
  }
}
