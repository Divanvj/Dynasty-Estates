/**
 * Copy as new listing (lister console design 6.7): what a copy keeps.
 *
 * A copy is a new draft with the wizard's fields and copies of the photos and
 * floor plan. It keeps none of the original's history: status, moderation
 * notes, sale, mandate, pause or withdrawal, views, or show day (a dated
 * event). The server sets the owner, status, public address, photos and score
 * itself (lib/server/listing-copy.ts).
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
  "propertyId",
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
 * Only the owner's own uploads are copied: a listing's photo list can be
 * edited from the browser, so it could name someone else's file. Uploads are
 * `listing-photos/<uid>/<uuid>.jpg` and `floor-plans/<uid>/<uuid>.<ext>`.
 */
export function isOwnFile(path: string, ownerId: string): boolean {
  if (!ownerId || !/^[A-Za-z0-9_-]+$/.test(ownerId)) return false;
  return new RegExp(`^(listing-photos|floor-plans)/${ownerId}/[A-Za-z0-9-]+\\.[a-z0-9]{2,5}$`).test(path);
}
