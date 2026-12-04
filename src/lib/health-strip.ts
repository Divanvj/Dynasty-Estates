/**
 * The console's health strip: one line that says whether the platform is
 * healthy (design 2026-12-04, "site health first"). Pure, tested in CI
 * (tests/console-part1.test.mjs). An item whose source cannot be read is
 * "unknown", never "ok": the console does not guess.
 */

export type HealthState = "ok" | "warning" | "error" | "unknown";

export type HealthItem = { id: string; label: string; state: HealthState; detail: string; href?: string };

const RANK: Record<HealthState, number> = { error: 3, warning: 2, unknown: 1, ok: 0 };

/** The worst state wins; problems are every item that is not ok, worst first. */
export function summarise(items: HealthItem[]): { state: HealthState; problems: HealthItem[] } {
  const problems = items.filter((i) => i.state !== "ok").sort((a, b) => RANK[b.state] - RANK[a.state]);
  return { state: problems[0]?.state ?? "ok", problems };
}

/** The go-live gauge: the share of go-live checks in the "ok" state. */
export function goLiveShare(checks: Array<{ state: string }>): number | null {
  if (!checks.length) return null;
  return Math.round((checks.filter((c) => c.state === "ok").length / checks.length) * 100);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SAST_MS = 2 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The uptime gauge's caption: honest about how much data there is. */
export function uptimeLabel(ratio: number | null, since: string | null, now: number): string {
  if (ratio === null || !since) return "No data yet";
  const pct = `${(Math.floor(ratio * 1000) / 10).toFixed(ratio >= 1 ? 0 : 1)}%`;
  const sinceMs = Date.parse(since);
  if (Number.isNaN(sinceMs) || now - sinceMs >= WEEK_MS) return `${pct} over 7 days`;
  const d = new Date(sinceMs + SAST_MS);
  return `${pct}, collecting since ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
