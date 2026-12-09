/**
 * "Listed 3 days ago" / "Updated yesterday" (tracker 2.25): how fresh a
 * listing is, in South African calendar days. Shown on the listing page; the
 * property cards can use the same words in the UI pass.
 *
 * Pure (no Firebase): tested in CI (tests/listing-insights.test.mjs).
 */

const DAY_MS = 86_400_000;
const SAST_MS = 2 * 3_600_000;

/** Whole SAST calendar days from `fromMs` to `nowMs` (0 = the same day). */
export function calendarDaysBetween(fromMs: number, nowMs: number): number {
  const day = (ms: number) => Math.floor((ms + SAST_MS) / DAY_MS);
  return Math.max(0, day(nowMs) - day(fromMs));
}

function ago(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return `${months} months ago`;
}

/**
 * "Updated …" when the listing was changed on a later day than it went live,
 * else "Listed …". Null without a valid publishing date.
 */
export function freshnessLabel(publishedAt: string | undefined, updatedAt: string | undefined, nowMs: number): string | null {
  const listed = publishedAt ? Date.parse(publishedAt) : NaN;
  if (!Number.isFinite(listed)) return null;
  const updated = updatedAt ? Date.parse(updatedAt) : NaN;
  if (Number.isFinite(updated) && calendarDaysBetween(listed, updated) >= 1) {
    return `Updated ${ago(calendarDaysBetween(updated, nowMs))}`;
  }
  return `Listed ${ago(calendarDaysBetween(listed, nowMs))}`;
}
