/**
 * Listing statistics (docs/dashboards/PLAN.md, F1). One document per listing
 * per day in `listing_stats`, id `{listingId}_{YYYYMMDD}`, counting views,
 * saves and contact clicks, and (tracker 2.19) how often the listing was shown
 * in a search, map or home list and opened from one. Written only by the server (/api/track, Admin
 * SDK); the listing's owner and admins may read them (firestore.rules).
 * No user id, IP address or cookie is stored — only the counts.
 *
 * Shared by the browser and the server, so nothing here imports Firebase.
 */

/**
 * `impression`: the listing's card was shown in a search, map or home list.
 * `click`: someone opened the listing from one of those cards.
 */
export const LISTING_EVENTS = ["view", "save", "contact", "impression", "click"] as const;
export type ListingEvent = (typeof LISTING_EVENTS)[number];

/** The counter field each event increments. */
export const EVENT_FIELD: Record<ListingEvent, "views" | "saves" | "contactClicks" | "impressions" | "clicks"> = {
  view: "views",
  save: "saves",
  contact: "contactClicks",
  impression: "impressions",
  click: "clicks",
};

export type DayStats = {
  /** SAST calendar day, "YYYY-MM-DD". */
  date: string;
  listingId: string;
  views: number;
  saves: number;
  contactClicks: number;
  /** Shown in a search, map or home list (counted from 16 Dec 2026). */
  impressions: number;
  /** Opened from one of those lists. */
  clicks: number;
};

/** Listing ids are Firestore document ids; reject anything else before a lookup. */
export const LISTING_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Impressions come in batches: the cards a visitor scrolled past, sent together. */
export const MAX_IMPRESSION_BATCH = 30;

const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|pingdom|curl|wget|python|node-fetch|axios/i;

/**
 * Known bots, link previews and automated browsers aren't visitors. The server
 * checks the request's user agent, and the browser checks its own before
 * sending: on live, App Hosting's front end gives the server a user agent of
 * its own (found 16 Dec), so only the browser's check stops crawlers that run
 * the page, such as Googlebot.
 */
export function isBotVisitor(client: { userAgent: string; webdriver?: boolean }): boolean {
  return !client.userAgent || BOT_UA.test(client.userAgent) || client.webdriver === true;
}

/**
 * The body /api/track accepts: `{ listingId, event }`, or for impressions
 * `{ event: "impression", listingIds: [...] }` (each listing once, at most
 * MAX_IMPRESSION_BATCH). Null for anything else.
 */
export function parseTrackBody(text: string): { event: ListingEvent; listingIds: string[] } | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { event, listingId, listingIds } = body as Record<string, unknown>;
  if (!(LISTING_EVENTS as readonly unknown[]).includes(event)) return null;
  const known = event as ListingEvent;
  if (listingIds !== undefined) {
    if (known !== "impression" || !Array.isArray(listingIds)) return null;
    if (listingIds.length === 0 || listingIds.length > MAX_IMPRESSION_BATCH) return null;
    if (!listingIds.every((id) => typeof id === "string" && LISTING_ID_PATTERN.test(id))) return null;
    return { event: known, listingIds: [...new Set(listingIds as string[])] };
  }
  if (typeof listingId !== "string" || !LISTING_ID_PATTERN.test(listingId)) return null;
  return { event: known, listingIds: [listingId] };
}

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000; // South Africa is UTC+2 all year.

/** The SAST calendar day of an instant, "YYYY-MM-DD". */
export function sastDay(at: Date | number = Date.now()): string {
  return new Date(new Date(at).getTime() + SAST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The last `days` SAST days, oldest first, ending today. */
export function lastDays(days: number, now: number = Date.now()): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(sastDay(now - i * 24 * 60 * 60 * 1000));
  return out;
}

export function statsDocId(listingId: string, day: string): string {
  return `${listingId}_${day.replace(/-/g, "")}`;
}

/** Fills missing days with zeros so a chart has one point per day. */
export function seriesFor(rows: DayStats[], days: string[]): DayStats[] {
  const byDay = new Map(rows.map((row) => [row.date, row]));
  const listingId = rows[0]?.listingId ?? "";
  return days.map((date) => byDay.get(date) ?? { date, listingId, views: 0, saves: 0, contactClicks: 0, impressions: 0, clicks: 0 });
}

export function sumStats(rows: DayStats[]) {
  return rows.reduce(
    (acc, row) => ({
      views: acc.views + row.views,
      saves: acc.saves + row.saves,
      contactClicks: acc.contactClicks + row.contactClicks,
      impressions: acc.impressions + row.impressions,
      clicks: acc.clicks + row.clicks,
    }),
    { views: 0, saves: 0, contactClicks: 0, impressions: 0, clicks: 0 },
  );
}

/**
 * This week (the last 7 days, today included) against the 7 before, from a
 * daily series oldest first (tracker 2.22). Null when the series is shorter
 * than 14 days.
 */
export function weekOnWeek(values: readonly number[]): { thisWeek: number; lastWeek: number } | null {
  if (values.length < 14) return null;
  const last14 = values.slice(-14);
  const total = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  return { lastWeek: total(last14.slice(0, 7)), thisWeek: total(last14.slice(7)) };
}

/** "4 this week, 2 more than the week before." in plain words. */
export function weekChangeWords(week: { thisWeek: number; lastWeek: number }): string {
  const { thisWeek, lastWeek } = week;
  if (thisWeek === 0 && lastWeek === 0) return "None this week or the week before.";
  const diff = thisWeek - lastWeek;
  const versus = diff === 0 ? "the same as the week before" : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than the week before`;
  return `${thisWeek} this week, ${versus}.`;
}
