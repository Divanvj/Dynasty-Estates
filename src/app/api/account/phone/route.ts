import { NextResponse } from "next/server";

import { phoneSettingsFor, savePhoneSettings } from "@/lib/server/agent-phone";
import { NotifyError, signedInCaller } from "@/lib/server/notify";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

/**
 * The signed-in agent's public phone (tracker 2.2): the number buyers may call
 * or WhatsApp from their listings and their page in the agent directory, and
 * whether it is shown. GET reads it; PUT `{ phone, showPhone }` saves it. Both
 * with `Authorization: Bearer <ID token>`. Only this route writes
 * `agent_contact/{uid}` (lib/server/agent-phone.ts).
 */
export async function GET(request: Request) {
  try {
    const caller = await signedInCaller(request);
    return NextResponse.json(await phoneSettingsFor(caller.uid), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failed(error, "Your phone setting couldn't be loaded. Try again in a moment.");
  }
}

export async function PUT(request: Request) {
  try {
    const caller = await signedInCaller(request);
    if (!allowRequest(`account-phone:${caller.uid}`, 20)) {
      return NextResponse.json({ error: "Too many changes at once. Try again in a minute." }, { status: 429 });
    }
    const body = await request.json().catch(() => null);
    return NextResponse.json({ ok: true, ...(await savePhoneSettings(caller.uid, body)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failed(error, "Your phone setting wasn't saved. Try again in a moment.");
  }
}

function failed(error: unknown, message: string) {
  if (error instanceof NotifyError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("[account/phone]", error);
  return NextResponse.json({ error: message }, { status: 500 });
}
