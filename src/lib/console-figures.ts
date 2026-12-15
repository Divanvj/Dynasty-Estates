/**
 * Comparing a lister-console figure with the period before it (lister
 * console A1, docs/superpowers/specs/2026-12-15-lister-console-design.md 6.5).
 *
 * Pure, no imports: tests/console-figures.test.mjs runs it under plain Node.
 */

/** The first day views, saves and phone and WhatsApp taps were counted (`listing_stats`). */
export const COUNTING_SINCE = "2026-11-11";

/** What a view is, as /api/track counts it: one per address per listing per 30 minutes, known bots skipped. */
export const VIEW_NOTE =
  "A view is one visit to the listing page. Repeat visits from the same connection within 30 minutes, and known bots, aren't counted.";

export type PeriodChange =
  | { kind: "none" }
  | { kind: "counting"; label: string }
  | { kind: "same" }
  | { kind: "change"; up: boolean; text: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-11" → "11 Nov", the same on server and browser (no locale). */
function shortDay(isoDay: string): string {
  const [, month, day] = isoDay.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

/** Whole number with comma groups, as formatNumber in ./formatters (the test keeps them equal). */
function grouped(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * `now` against `before`. `beforeStart` is the previous period's first day
 * (YYYY-MM-DD): when it falls before COUNTING_SINCE the previous period is
 * incomplete, so there is nothing fair to compare with. Pass it only for
 * figures from `listing_stats`; enquiries were recorded before that date.
 */
export function comparePeriods(
  now: number,
  before: number,
  opts: { unit?: "%" | "count"; beforeStart?: string } = {},
): PeriodChange {
  if (now === 0 && before === 0) return { kind: "none" };
  if (opts.beforeStart && opts.beforeStart < COUNTING_SINCE) {
    return { kind: "counting", label: `Counting began ${shortDay(COUNTING_SINCE)}` };
  }
  const diff = now - before;
  if (diff === 0) return { kind: "same" };
  const up = diff > 0;
  if (before === 0 || opts.unit === "count") {
    return { kind: "change", up, text: `${up ? "+" : "−"}${grouped(Math.abs(diff))}` };
  }
  return { kind: "change", up, text: `${Math.round((Math.abs(diff) / before) * 100)}%` };
}
