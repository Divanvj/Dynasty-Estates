import { NextResponse } from "next/server";

import { isBotVisitor, parseTrackBody, type ListingEvent } from "@/lib/listing-stats";
import { AdminUnavailableError } from "@/lib/server/firebase-admin";
import { recordListingEvents } from "@/lib/server/listing-stats";
import { allowRequest, clientKey } from "@/lib/server/telemetry";

/**
 * Public: counts a listing view, save or contact click (docs/dashboards/PLAN.md,
 * F1), and a listing shown in a search, map or home list or opened from one
 * (tracker 2.19). Body `{ listingId, event }`, or for impressions
 * `{ event: "impression", listingIds: [...] }` (lib/listing-stats.ts
 * parseTrackBody). Nothing identifying is stored; the caller's address is used
 * only in memory to throttle repeats, and is never written.
 *
 * Limits per address: a view, impression or click of the same listing counts
 * once per 30 minutes, a save or contact click once per minute, and 120
 * requests a minute overall.
 * This is per server instance, so it blunts casual inflation, not a determined
 * attack — the counts are a guide, not an audited figure.
 *
 * Bots: on live, App Hosting's front end gives this route a user agent of its
 * own, so the check below only works locally and in tests. The browser runs
 * the same check on its own user agent before sending (lib/track-client.ts),
 * which is what keeps out crawlers that run the page, such as Googlebot.
 */

const REPEAT_WINDOW_MS: Record<ListingEvent, number> = {
  view: 30 * 60 * 1000,
  save: 60 * 1000,
  contact: 60 * 1000,
  impression: 30 * 60 * 1000,
  click: 30 * 60 * 1000,
};

export async function POST(request: Request) {
  if (isBotVisitor({ userAgent: request.headers.get("user-agent") ?? "" })) return new NextResponse(null, { status: 204 });

  const text = await request.text();
  // A batch of 30 impressions is under 2,000 characters.
  if (text.length > 4000) return NextResponse.json({ counted: false }, { status: 413 });
  const parsed = parseTrackBody(text);
  if (!parsed) return NextResponse.json({ counted: false }, { status: 400 });
  const { event, listingIds } = parsed;
  const batch = event === "impression";

  const who = clientKey(request);
  if (!allowRequest(`track:${who}`, 120)) return NextResponse.json({ counted: false }, { status: 429 });
  // A repeat inside the window is accepted quietly but not counted again.
  const fresh = listingIds.filter((id) => allowRequest(`track:${who}:${event}:${id}`, 1, REPEAT_WINDOW_MS[event]));
  if (!fresh.length) return NextResponse.json({ counted: batch ? 0 : false, reason: "repeat" });

  try {
    const counted = await recordListingEvents(fresh, event);
    // Impressions answer with how many were counted; single events keep their yes or no.
    return NextResponse.json({ counted: batch ? counted : counted === 1 });
  } catch (error) {
    if (error instanceof AdminUnavailableError) {
      return NextResponse.json({ counted: false, reason: "not-configured" }, { status: 503 });
    }
    console.error("[track] event not recorded", error);
    return NextResponse.json({ counted: false }, { status: 500 });
  }
}
