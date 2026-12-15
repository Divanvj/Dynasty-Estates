/**
 * Listing statistics (docs/dashboards/PLAN.md, F1). One document per listing
 * per day in `listing_stats`, id `{listingId}_{YYYYMMDD}`, counting views,
 * saves and contact clicks. Written only by the server (/api/track, Admin
 * SDK); the listing's owner and admins may read them (firestore.rules).
 * No user id, IP address or cookie is stored — only the counts.
 *
 * Shared by the browser and the server, so nothing here imports Firebase.
 */

export const LISTING_EVENTS = ["view", "save", "contact"] as const;
export type ListingEvent = (typeof LISTING_EVENTS)[number];

/** The counter field each event increments. */
export const EVENT_FIELD: Record<ListingEvent, "views" | "saves" | "contactClicks"> = {
  view: "views",
  save: "saves",
  contact: "contactClicks",
};

export type DayStats = {
  /** SAST calendar day, "YYYY-MM-DD". */
  date: string;
  listingId: string;
  views: number;
  saves: number;
  contactClicks: number;
};

/** Listing ids are Firestore document ids; reject anything else before a lookup. */
export const LISTING_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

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
  return days.map((date) => byDay.get(date) ?? { date, listingId, views: 0, saves: 0, contactClicks: 0 });
}

export function sumStats(rows: DayStats[]) {
  return rows.reduce(
    (acc, row) => ({ views: acc.views + row.views, saves: acc.saves + row.saves, contactClicks: acc.contactClicks + row.contactClicks }),
    { views: 0, saves: 0, contactClicks: 0 },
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
