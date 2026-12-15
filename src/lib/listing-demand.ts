/**
 * "Buyers looking for a home like yours" (tracker 2.22): how many people's
 * saved searches match a listing, how many saved it, and who a price cut
 * would reach. Counts only, never who; the listing's own owner is never
 * counted. The server (lib/server/listing-demand.ts) gathers the facts with
 * the same matcher the saved-search and price-drop e-mails use
 * (matchesCriteria), so these figures and those e-mails agree.
 *
 * Pure (no Firebase): tested in CI (tests/listing-insights.test.mjs).
 */

/** The price cut the panel models: 5%. */
export const PRICE_CUT_FRACTION = 0.05;

export function cutPrice(price: number): number {
  return Math.round(price * (1 - PRICE_CUT_FRACTION));
}

export type DemandSearch = {
  /** Who saved the search. */
  uid: string;
  /** Alerts on: the price-drop e-mail would reach them. */
  alerts: boolean;
  matchesNow: boolean;
  /** Whether it would match at cutPrice(price). */
  matchesAfterCut: boolean;
};

export type ListingDemand = {
  /** People with at least one saved search this listing matches today. */
  searchers: number;
  /** People who saved this listing. */
  savers: number;
  /** People a 5% price cut would e-mail: those who saved it, and those with an alerting search that matches the lower price (the nightly price-drop job's audience). */
  priceCutAudience: number;
  /** People whose saved searches don't match today but would at the lower price (mostly a price ceiling just below this one). */
  newSearchersAtCut: number;
  cutPercent: number;
};

export function countDemand(ownerUid: string, savers: Iterable<string>, searches: readonly DemandSearch[]): ListingDemand {
  const others = (uid: string) => Boolean(uid) && uid !== ownerUid;
  const saved = new Set([...savers].filter(others));
  const now = new Set<string>();
  const afterCut = new Set<string>();
  const alertedAfterCut = new Set<string>();
  for (const s of searches) {
    if (!others(s.uid)) continue;
    if (s.matchesNow) now.add(s.uid);
    if (s.matchesAfterCut) afterCut.add(s.uid);
    if (s.alerts && s.matchesAfterCut) alertedAfterCut.add(s.uid);
  }
  return {
    searchers: now.size,
    savers: saved.size,
    priceCutAudience: new Set([...saved, ...alertedAfterCut]).size,
    newSearchersAtCut: [...afterCut].filter((uid) => !now.has(uid)).length,
    cutPercent: Math.round(PRICE_CUT_FRACTION * 100),
  };
}

/** One sentence per figure, for the panel and its screen-reader text. */
export function demandSentences(d: ListingDemand): string[] {
  const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
  const lines = [
    d.searchers
      ? `${people(d.searchers)} ${d.searchers === 1 ? "has" : "have"} a saved search this home matches.`
      : "No saved search matches this home yet.",
    d.savers ? `${people(d.savers)} saved this home.` : "Nobody has saved this home yet.",
  ];
  if (d.priceCutAudience) {
    lines.push(`A ${d.cutPercent}% price cut would be e-mailed to up to ${people(d.priceCutAudience)}.`);
  }
  if (d.newSearchersAtCut) {
    lines.push(`At ${d.cutPercent}% less, it would also match the saved searches of ${people(d.newSearchersAtCut)}.`);
  }
  return lines;
}
