/**
 * Which for-sale and to-rent area pages exist (tracker 2.23).
 *
 * The area pages take any province and city from the address, so a made-up
 * one such as /for-sale/xyzzy/nowhere used to render a full page saying there
 * were no homes there: an endless supply of empty pages for search engines to
 * find, which can count against the whole site. Now a page exists for a real
 * province, and for a city we know or that has homes. A real place with no
 * homes yet still shows (a visitor may want it) but asks search engines not to
 * index it.
 *
 * Pure: no imports, so tests/area-pages.test.mjs runs it directly.
 */

/**
 * A place name reduced to letters and digits joined by dashes, for comparing
 * names however they were written in an address: "Gqeberha (Port Elizabeth)",
 * "gqeberha-(port-elizabeth)" and "Gqeberha  Port-Elizabeth" all match.
 */
export function areaSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A place name as the site's own links write it in an address: lower case, spaces as dashes. */
export function pathSlug(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, "-");
}

/** The known city a slug names, by its proper name, or null when it is not one of them. */
export function knownCityName(citySlug: string, knownCities: readonly string[]): string | null {
  const want = areaSlug(citySlug);
  if (!want) return null;
  return knownCities.find((name) => areaSlug(name) === want) ?? null;
}

export type AreaVerdict = "not-found" | "noindex" | "index";

/**
 * Whether an area page exists, and whether search engines should index it.
 * `cityKnown` is left out for a province page.
 */
export function areaVerdict(args: { provinceKnown: boolean; cityKnown?: boolean; homes: number }): AreaVerdict {
  if (!args.provinceKnown) return "not-found";
  if (args.cityKnown === false && args.homes === 0) return "not-found";
  return args.homes > 0 ? "index" : "noindex";
}

/** The page's robots setting: an empty area stays out of search results but its links are still followed. */
export function areaRobots(verdict: AreaVerdict): { index: boolean; follow: boolean } | undefined {
  return verdict === "noindex" ? { index: false, follow: true } : undefined;
}
