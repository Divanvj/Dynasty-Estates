import { NextResponse } from "next/server";

import type { ListingAction } from "@/lib/console-listings";
import { consoleRoute } from "@/lib/server/console-auth";
import { ListingActionError, actOnListing, deleteListing, listListings, listingDetail, setExample } from "@/lib/server/console-listings";
import { PlanInputError } from "@/lib/server/agent-plans";
import { ListingDecisionError } from "@/lib/server/moderation-decision";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

function failure(error: unknown) {
  if (error instanceof ListingActionError || error instanceof ListingDecisionError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof PlanInputError) return NextResponse.json({ error: error.message }, { status: 400 });
  throw error;
}

/** Listings (console part 4c). GET: every listing; with ?id= one listing with its stats and allowed actions. */
export const GET = consoleRoute(async (request) => {
  const id = new URL(request.url).searchParams.get("id");
  try {
    return NextResponse.json(id ? await listingDetail(id) : await listListings(), NO_STORE);
  } catch (error) {
    return failure(error);
  }
});

const ACTIONS = new Set<ListingAction>(["approve", "needsChanges", "reject", "pause", "archive", "restoreDraft"]);

/**
 * POST `{ id, action, note? }` (a status action), `{ id, example: boolean }`
 * or `{ id, delete: true, confirm: "<title>" }`. Every change is recorded.
 */
export const POST = consoleRoute(async (request, caller) => {
  const body = (await request.json().catch(() => null)) as { id?: unknown; action?: unknown; note?: unknown; example?: unknown; delete?: unknown; confirm?: unknown } | null;
  try {
    if (!body || typeof body.id !== "string") return NextResponse.json({ error: "Send the listing's id." }, { status: 400 });
    let note: string;
    if (body.delete === true) {
      note = await deleteListing(body.id, body.confirm, caller);
      return NextResponse.json({ ok: true, deleted: true, note }, NO_STORE);
    }
    if (typeof body.example === "boolean") note = await setExample(body.id, body.example, caller);
    else if (typeof body.action === "string" && ACTIONS.has(body.action as ListingAction)) note = await actOnListing(body.id, body.action as ListingAction, body.note, caller);
    else return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    return NextResponse.json({ ok: true, note, detail: await listingDetail(body.id) }, NO_STORE);
  } catch (error) {
    return failure(error);
  }
});
