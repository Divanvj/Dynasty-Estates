/**
 * A listing's public address (/property/<slug>). The slug is made from the
 * title, so two listings with the same title can share one; a copy would make
 * that common (lister console A2).
 *
 * Pure (no imports): tested by tests/listing-copy.test.mjs.
 */

/** A copy's own address: the original's, with a few characters of the copy's id. */
export function copySlug(slug: unknown, sourceId: string, newId: string): string {
  const base = typeof slug === "string" && slug ? slug : sourceId;
  return `${base}-${newId.slice(0, 5).toLowerCase()}`;
}

const LIVE = new Set(["Published", "Under offer"]);

/**
 * The listing an address opens: an exact id first, then a live listing with
 * that slug before a sold or let one, so a relisted home's address doesn't
 * open its old sale.
 */
export function pickBySlug<T extends { id: string; slug: string; status: string }>(records: T[], slug: string): T | null {
  const byId = records.find((record) => record.id === slug);
  if (byId) return byId;
  const matches = records.filter((record) => record.slug === slug);
  return matches.find((record) => LIVE.has(record.status)) ?? matches[0] ?? null;
}
