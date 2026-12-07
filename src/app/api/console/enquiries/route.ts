import { NextResponse } from "next/server";

import { consoleRoute } from "@/lib/server/console-auth";
import { EnquiryActionError, actOnEnquiry, asType, enquiryDetail, revealEnquiry, type EnquiryAction } from "@/lib/server/console-enquiries";
import { getForms } from "@/lib/server/console-forms";
import { PlanInputError } from "@/lib/server/agent-plans";
import { PractitionerDecisionError } from "@/lib/server/practitioner-decision";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

function failure(error: unknown) {
  if (error instanceof EnquiryActionError || error instanceof PractitionerDecisionError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof PlanInputError) return NextResponse.json({ error: error.message }, { status: 400 });
  throw error;
}

/**
 * Enquiries (console part 4a). GET: the list (counts, stages, latest 100), or
 * with ?type=&id= one enquiry without its personal details.
 */
export const GET = consoleRoute(async (request) => {
  const url = new URL(request.url);
  const type = asType(url.searchParams.get("type"));
  const id = url.searchParams.get("id");
  if (!type || !id) return NextResponse.json(await getForms(), NO_STORE);
  try {
    return NextResponse.json(await enquiryDetail(type, id), NO_STORE);
  } catch (error) {
    return failure(error);
  }
});

/**
 * POST `{ type, id, reveal: true }`: the personal details, recorded in the
 * event log (owner decision, 7 Dec 2026). POST `{ type, id, action, … }`: one
 * of the actions in src/lib/server/console-enquiries.ts.
 */
export const POST = consoleRoute(async (request, caller) => {
  const body = (await request.json().catch(() => null)) as ({ type?: unknown; id?: unknown; reveal?: unknown } & Partial<EnquiryAction>) | null;
  const type = asType(body?.type);
  if (!type || typeof body?.id !== "string") return NextResponse.json({ error: "Send the enquiry's type and id." }, { status: 400 });
  try {
    if (body.reveal === true) return NextResponse.json(await revealEnquiry(type, body.id, caller), NO_STORE);
    if (typeof body.action !== "string") return NextResponse.json({ error: "Send an action." }, { status: 400 });
    const note = await actOnEnquiry(type, body.id, body as EnquiryAction, caller);
    return NextResponse.json({ ok: true, note, detail: await enquiryDetail(type, body.id) }, NO_STORE);
  } catch (error) {
    return failure(error);
  }
});
