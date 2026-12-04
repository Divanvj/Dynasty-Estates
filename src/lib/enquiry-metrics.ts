/**
 * Figures for the console's People & Enquiries section. Pure, tested in CI
 * (tests/console-part1.test.mjs). They read stages and times only, never what
 * a person wrote or how to reach them.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SAST_MS = 2 * HOUR_MS;

/** How many sit at each stage; a record without a status is "new" (as the app files it). */
export function stageCounts(docs: Array<{ status?: string }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of docs) {
    const s = d.status || "new";
    out[s] = (out[s] ?? 0) + 1;
  }
  return out;
}

/** Average hours from filing to the first reply, over records that have had one. */
export function avgFirstReplyHours(docs: Array<{ createdAt: number | null; firstRespondedAt: number | null }>): number | null {
  const waits = docs
    .filter((d) => d.createdAt !== null && d.firstRespondedAt !== null && d.firstRespondedAt >= d.createdAt)
    .map((d) => (d.firstRespondedAt! - d.createdAt!) / HOUR_MS);
  if (!waits.length) return null;
  return Math.round((waits.reduce((a, b) => a + b, 0) / waits.length) * 10) / 10;
}

/** Records still "new" after `hours`: someone has been waiting for a reply. */
export function needsReply(docs: Array<{ status?: string; createdAt: number | null }>, now: number, hours = 24): number {
  return docs.filter((d) => (d.status || "new") === "new" && d.createdAt !== null && now - d.createdAt > hours * HOUR_MS).length;
}

/** Counts per South African day for the last `days` days, oldest first, today last. */
export function dailyCounts(times: number[], days: number, now: number): number[] {
  const out = new Array<number>(days).fill(0);
  const today = Math.floor((now + SAST_MS) / DAY_MS);
  for (const t of times) {
    const ago = today - Math.floor((t + SAST_MS) / DAY_MS);
    if (ago >= 0 && ago < days && t <= now) out[days - 1 - ago] += 1;
  }
  return out;
}
