/**
 * The one listing score, out of 100 (lister console design 6.7). The wizard,
 * the console lists, the listing page and moderation all use it, so a lister
 * sees the same number everywhere. Each of them works it out afresh; the
 * server also stores it as `qualityScore` when a listing is sent for review
 * (lib/server/listing-status.ts). The browser may not write it (item 2.7).
 *
 * Pure on purpose: no imports, so `tests/listing-score.test.mjs` runs it
 * with plain node.
 */

export type ScoreKey = "photos" | "description" | "truecost" | "size" | "floorplan" | "tour" | "showday" | "backup";

export type ScoreInput = {
  photoCount: number;
  descriptionLength: number;
  floorSizeSqm: number | null;
  hasFloorPlan: boolean;
  hasTour: boolean;
  hasShowDay: boolean;
  /** Sale: the monthly rates. Rental: the deposit. */
  hasTrueCost: boolean;
  /** Solar, a battery inverter, a borehole or water tanks. */
  hasBackup: boolean;
};

export type ScoreItem = { key: ScoreKey; label: string; done: boolean; points: number; tip: string };

/** Points per item, in the order they are listed. They add up to 100. */
export const SCORE_WEIGHTS: Record<ScoreKey, number> = {
  photos: 25,
  description: 15,
  truecost: 15,
  size: 10,
  floorplan: 10,
  tour: 10,
  showday: 10,
  backup: 5,
};

/**
 * The wizard step that fixes each item, and the words on its link. A link to
 * /seller/listings/[id]/edit?fix=<key> opens that step and scrolls to the
 * element with id `fix-<key>`.
 */
export const SCORE_FIX: Record<ScoreKey, { step: number; label: string }> = {
  photos: { step: 5, label: "Add photos" },
  description: { step: 5, label: "Edit the description" },
  truecost: { step: 4, label: "Add the monthly costs" },
  size: { step: 2, label: "Add the floor size" },
  floorplan: { step: 5, label: "Add a floor plan" },
  tour: { step: 5, label: "Add a tour link" },
  showday: { step: 5, label: "Set a show day" },
  backup: { step: 3, label: "Tick solar or water backup" },
};

export const BACKUP_FEATURES = ["solar_system", "inverter_battery", "borehole", "water_tanks"];

export function isScoreKey(value: string | null | undefined): value is ScoreKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SCORE_WEIGHTS, value);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function listingScore(input: ScoreInput): { score: number; items: ScoreItem[] } {
  const size = input.floorSizeSqm ?? 0;
  const facts: Record<ScoreKey, { label: string; done: boolean; tip: string }> = {
    photos: {
      label: "8 or more photos",
      done: input.photoCount >= 8,
      tip: `${plural(input.photoCount, "photo", "photos")} now. Listings with more photos get more enquiries.`,
    },
    description: {
      label: "A description of 300 characters or more",
      done: input.descriptionLength >= 300,
      tip: `${plural(input.descriptionLength, "character", "characters")} now. Say what the photos can't: the street, the light, the schools.`,
    },
    truecost: {
      label: "Monthly costs",
      done: input.hasTrueCost,
      tip: "The rates and any levy for a sale, or the deposit for a rental. Buyers want to know what the home costs each month.",
    },
    size: {
      label: "Floor size",
      done: size > 0,
      tip: "Buyers compare homes per m². Without it, the price comparison falls back to the total price.",
    },
    floorplan: {
      label: "Floor plan",
      done: input.hasFloorPlan,
      tip: "Shown as its own tab on the listing page.",
    },
    tour: {
      label: "Video or 3D tour",
      done: input.hasTour,
      tip: "A Matterport, YouTube or Vimeo link, shown as its own tab.",
    },
    showday: {
      label: "Show day",
      done: input.hasShowDay,
      tip: "The show day is shown on the listing page and in search.",
    },
    backup: {
      label: "Solar or water backup, if the home has it",
      done: input.hasBackup,
      tip: "Tick it only if the home has it. Buyers look for homes that keep going through load-shedding and water cuts.",
    },
  };
  const items = (Object.keys(SCORE_WEIGHTS) as ScoreKey[]).map((key) => ({ key, points: SCORE_WEIGHTS[key], ...facts[key] }));
  return { score: items.reduce((sum, item) => sum + (item.done ? item.points : 0), 0), items };
}

function filled(value: unknown): boolean {
  return typeof value === "string" ? value.trim().length > 0 : typeof value === "number" && value > 0;
}

/**
 * A show day counts until the day after it (the cut-off lib/on-show.ts uses,
 * so the server and the browser agree); a past one no longer earns its points.
 * Whole days: a date's noon minus today's midnight, rounded down.
 */
function showStillAhead(isoDate: unknown, now: Date): boolean {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const when = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(when.getTime())) return false;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((when.getTime() - startOfToday.getTime()) / 86_400_000) >= -1;
}

/** The score's facts from a stored `properties` document. */
export function scoreInputFromDoc(doc: Record<string, unknown>, now: Date = new Date()): ScoreInput {
  const gallery = Array.isArray(doc.gallery) ? doc.gallery : null;
  const size = Number(doc.floorSizeSqm ?? 0);
  const features = Array.isArray(doc.features) ? doc.features : [];
  const onShow = doc.onShow as { isoDate?: unknown } | null | undefined;
  return {
    photoCount: gallery ? gallery.length : filled(doc.image) ? 1 : 0,
    descriptionLength: typeof doc.description === "string" ? doc.description.trim().length : 0,
    floorSizeSqm: Number.isFinite(size) && size > 0 ? size : null,
    hasFloorPlan: filled(doc.floorPlanUrl),
    hasTour: filled(doc.virtualTourUrl),
    hasShowDay: showStillAhead(onShow?.isoDate, now),
    hasTrueCost: doc.listingType === "rent" ? filled(doc.depositRequired) : filled(doc.ratesAndTaxes),
    hasBackup: features.some((f) => BACKUP_FEATURES.includes(String(f))),
  };
}
