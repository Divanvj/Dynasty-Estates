// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { countDemand, cutPrice, type ListingDemand } from "@/lib/listing-demand";
import { priceNumber } from "@/lib/price-drops";
import { criteriaFromParams, matchesCriteria, type SearchableListing } from "@/lib/search-criteria";

import { adminDb } from "./firebase-admin";

/**
 * The facts behind "Buyers looking for a home like yours" (tracker 2.22).
 * Other people's saved searches and saved homes are server-only reading, so
 * the owner's browser asks /api/listings/[id]/insights and gets counts back,
 * never who.
 *
 * Like the price-drop job (server/price-drops.ts), saved homes are read as the
 * whole `savedProperties` collection group: a filter on propertyId would need
 * a collection-group index. Fine at this size; index `propertyId` once saved
 * homes run to five figures.
 */

export class DemandError extends Error {
  constructor(
    message: string,
    public status: 403 | 404,
  ) {
    super(message);
  }
}

function searchable(data: FirebaseFirestore.DocumentData): SearchableListing {
  return {
    title: String(data.title ?? ""),
    location: String(data.location ?? ""),
    description: String(data.description ?? ""),
    suburb: String(data.suburb ?? ""),
    city: String(data.city ?? ""),
    province: String(data.province ?? ""),
    features: Array.isArray(data.features) ? data.features.map(String) : [],
    type: String(data.type ?? "House"),
    listingType: String(data.listingType ?? "sale"),
    beds: Number(data.beds ?? 0),
    baths: Number(data.baths ?? 0),
    parking: Number(data.parking ?? 0),
    furnishedStatus: typeof data.furnishedStatus === "string" ? data.furnishedStatus : undefined,
    numericPrice: priceNumber(data.price),
  };
}

/** Only the listing's owner (or an admin) may ask. */
export async function listingDemand(caller: { uid: string; admin: boolean }, listingId: string): Promise<ListingDemand> {
  const db = adminDb();
  const snap = await db.collection("properties").doc(listingId).get();
  if (!snap.exists) throw new DemandError("That listing no longer exists.", 404);
  const data = snap.data() ?? {};
  const ownerId = String(data.ownerId ?? "");
  if (ownerId !== caller.uid && !caller.admin) throw new DemandError("Only the listing's owner can see this.", 403);

  const listing = searchable(data);
  const lower = { ...listing, numericPrice: cutPrice(listing.numericPrice) };

  const [savedSnap, searchSnap] = await Promise.all([db.collectionGroup("savedProperties").get(), db.collection("saved_searches").get()]);
  const savers = savedSnap.docs
    .filter((d) => String(d.get("propertyId") ?? d.id) === listingId)
    .map((d) => d.ref.parent.parent?.id ?? "");
  const searches = searchSnap.docs.map((d) => {
    const criteria = criteriaFromParams(new URLSearchParams(String(d.get("query") ?? "")));
    return {
      uid: String(d.get("userId") ?? ""),
      alerts: d.get("alerts") === true,
      matchesNow: listing.numericPrice > 0 && matchesCriteria(listing, criteria),
      matchesAfterCut: lower.numericPrice > 0 && matchesCriteria(lower, criteria),
    };
  });
  return countDemand(ownerId, savers, searches);
}
