/**
 * Copy as new listing (lister console design 6.7): what a copy keeps.
 *
 * A copy is a new draft with the wizard's fields and copies of the photos and
 * floor plan. It keeps none of the original's history: status, moderation
 * notes, sale, mandate, pause or withdrawal, views, or show day (a dated
 * event). The server sets the owner, status, public address, photos and score
 * itself (lib/server/listing-copy.ts), gives the copy its own physical record
 * (so editing the copy never rewrites the original's), and records
 * `copiedFrom` for moderators.
 *
 * Pure (no imports): tested by tests/listing-copy.test.mjs.
 */

export const COPY_FIELDS = [
  "title",
  "location",
  "suburb",
  "city",
  "province",
  "price",
  "listingType",
  "leaseTerm",
  "depositRequired",
  "furnishedStatus",
  "monthlyLevy",
  "ratesAndTaxes",
  "type",
  "category",
  "tag",
  "beds",
  "baths",
  "parking",
  "erfSizeSqm",
  "floorSizeSqm",
  "area",
  "features",
  "description",
  "virtualTourUrl",
  "agentId",
] as const;

export function copyFields(doc: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of COPY_FIELDS) {
    if (doc[field] !== undefined) out[field] = doc[field];
  }
  return out;
}

/**
 * A listing Dynasty didn't approve (Archived for any reason but the lister's
 * own withdrawal, older archives included) stays as it is: copying it would
 * file it again as if new. A withdrawn one may come back as a copy.
 */
export function copyRefusal(doc: { status?: unknown; archivedReason?: unknown }): string | null {
  if (doc.status === "Archived" && doc.archivedReason !== "withdrawn") {
    return "A listing that wasn't approved can't be copied.";
  }
  return null;
}

/**
 * The photo addresses to copy, cover first: the gallery, or the single cover
 * of an older listing. The gallery can be written from the browser, so
 * repeats are dropped and no more than a listing may hold are copied.
 */
export function photosToCopy(doc: { gallery?: unknown; image?: unknown }, max: number): string[] {
  const list = Array.isArray(doc.gallery) && doc.gallery.length ? doc.gallery : [doc.image];
  const urls = list.filter((url): url is string => typeof url === "string" && url.length > 0);
  return [...new Set(urls)].slice(0, max);
}

/** The physical record (size, rooms, location) for a copy, as a new listing gets one (seller-listings.ts). */
export function physicalRecordOf(doc: Record<string, unknown>, ownerId: string): Record<string, unknown> {
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  return {
    ownerId,
    erfSizeSqm: num(doc.erfSizeSqm) ?? 0,
    floorSizeSqm: num(doc.floorSizeSqm) ?? 0,
    bedrooms: num(doc.beds),
    bathrooms: num(doc.baths),
    parkingSpaces: num(doc.parking),
    propertyType: typeof doc.type === "string" ? doc.type : "",
    location: typeof doc.location === "string" ? doc.location : "",
    city: typeof doc.city === "string" ? doc.city : "",
    province: typeof doc.province === "string" ? doc.province : "",
  };
}

/**
 * Only the owner's own uploads are copied: a listing's photo list can be
 * edited from the browser, so it could name someone else's file. Uploads are
 * `listing-photos/<uid>/<uuid>.jpg` and `floor-plans/<uid>/<uuid>.<ext>`.
 */
export function isOwnFile(path: string, ownerId: string): boolean {
  if (!ownerId || !/^[A-Za-z0-9_-]+$/.test(ownerId)) return false;
  return new RegExp(`^(listing-photos|floor-plans)/${ownerId}/[A-Za-z0-9-]+\\.[a-z0-9]{2,5}$`).test(path);
}
