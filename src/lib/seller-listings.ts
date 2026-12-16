import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import { deleteObject, ref } from "firebase/storage";

import { db, isFirebaseConfigured, storage } from "./firebase";
import { formatListingPrice } from "./formatters";
import { asArchivedReason, asPausedBy, asWaitingFor, type ArchivedReason, type PausedBy, type WaitingFor } from "./listing-labels";
import { listingScore, scoreInputFromDoc, type ScoreInput } from "./listing-score";
import { storagePathFromDownloadUrl } from "./storage-urls";
import { addPhotoFingerprints, type ListingFloorPlan, type ListingPhoto } from "./photo-intake";
import type { ListingLifecycleStatus } from "./types/domain";
import { parseTourUrl } from "./virtual-tour";

// Re-exported for the call sites that already import it from here. The single
// definition lives in ./types/domain — do not redeclare it in this file.
export type { ListingLifecycleStatus };

export type SellerListing = {
  id: string;
  propertyId?: string;
  title: string;
  price: string;
  numericPrice?: number;
  status: ListingLifecycleStatus;
  views: number;
  location?: string;
  type?: string;
  listingType?: "sale" | "rent";
  leaseTerm?: string;
  depositRequired?: string;
  furnishedStatus?: string;
  beds?: number;
  baths?: number;
  erfSizeSqm?: number;
  floorSizeSqm?: number;
  features?: string[];
  qualityScore?: number;
  image?: string;
  createdAt?: string;
  updatedAt?: string;
  /** The moderator's note when a listing is sent back or rejected. */
  moderationFeedback?: string;
  city?: string;
  publishedAt?: string;
  /** The listing score's facts (`lib/listing-score.ts`). */
  photoCount?: number;
  hasFloorPlan?: boolean;
  hasTour?: boolean;
  hasShowDay?: boolean;
  descriptionLength?: number;
  /** Sale: the monthly rates are given. Rental: the deposit is. */
  hasTrueCost?: boolean;
  /** Solar, a battery inverter, a borehole or water tanks is ticked. */
  hasBackup?: boolean;
  /** Why a `Paused` listing is paused, and since when (ISO). Written by the server only. */
  pausedBy?: PausedBy;
  pausedAt?: string;
  /** What an `Approved` listing waits for before it goes live (lister console A3). Written by the server only. */
  waitingFor?: WaitingFor;
  /** What "Put back on the market" restores. */
  pausedFrom?: "Published" | "Under offer";
  /** Why an `Archived` listing is archived. Written by the server only. */
  archivedReason?: ArchivedReason;
  withdrawnAt?: string;
  /** Agent compliance (PLAN.md F3): the mandate held and when the seller signed the disclosure form. */
  mandateType?: MandateType;
  /** "YYYY-MM-DD", self-attested by the agent; no document is stored. */
  disclosureSignedOn?: string;
};

export type MandateType = "sole" | "open";
export const MANDATE_LABEL: Record<MandateType, string> = { sole: "Sole mandate", open: "Open mandate" };

export type ListingFormData = {
  ownerId: string;
  title: string;
  location: string;
  suburb?: string;
  city?: string;
  province?: string;
  price: string;
  type: string;
  listingType?: "sale" | "rent";
  leaseTerm?: string;
  depositRequired?: string;
  furnishedStatus?: string;
  /** Undefined until answered; a typed 0 (a farm, a studio) is an answer. */
  beds?: number;
  baths?: number;
  parking?: number;
  erfSizeSqm?: number;
  floorSizeSqm?: number;
  monthlyLevy?: string;
  ratesAndTaxes?: string;
  features?: string[];
  description: string;
  image: string;
  gallery?: string[];
  /** Checked, uploaded photos; the first is the cover. Supersedes image/gallery. */
  photos?: ListingPhoto[];
  /** Optional plan attached by the agent; shown as the listing's Floor Plan tab. */
  floorPlan?: ListingFloorPlan;
  /** Optional show day, entered by the agent. */
  onShow?: { isoDate: string; time: string; directionsNote?: string };
  /** Optional Matterport / YouTube / Vimeo link; shown as the listing's tour tab. */
  virtualTourUrl?: string;
  status?: ListingLifecycleStatus;
};

/** The listing score's facts from a listing as the console loads it. */
export function scoreInputOf(listing: SellerListing): ScoreInput {
  return {
    photoCount: listing.photoCount ?? 0,
    descriptionLength: listing.descriptionLength ?? 0,
    floorSizeSqm: listing.floorSizeSqm ?? null,
    hasFloorPlan: Boolean(listing.hasFloorPlan),
    hasTour: Boolean(listing.hasTour),
    hasShowDay: Boolean(listing.hasShowDay),
    hasTrueCost: Boolean(listing.hasTrueCost),
    hasBackup: Boolean(listing.hasBackup),
  };
}

/**
 * The listing score of a wizard form, worked out from the fields exactly as
 * they will be stored, so the wizard shows the number the listing gets.
 */
export function formScore(formData: Partial<ListingFormData>) {
  const photos = formData.photos ?? [];
  const image = photos[0]?.url ?? formData.image;
  return listingScore(
    scoreInputFromDoc({
      gallery: photos.length > 0 ? photos.map((photo) => photo.url) : formData.gallery ?? (image ? [image] : []),
      description: formData.description,
      floorSizeSqm: formData.floorSizeSqm,
      floorPlanUrl: formData.floorPlan?.url,
      virtualTourUrl: parseTourUrl(formData.virtualTourUrl)?.url,
      onShow: formData.onShow,
      listingType: formData.listingType,
      depositRequired: formData.depositRequired,
      ratesAndTaxes: formData.ratesAndTaxes,
      features: formData.features,
    }),
  );
}

/** A stored time as ISO: the server writes some as strings, some as Timestamps. */
function isoOf(value: unknown): string | undefined {
  if (typeof value === "string" && value) return value;
  const date = (value as { toDate?: () => Date } | null | undefined)?.toDate?.();
  return date ? date.toISOString() : undefined;
}

export async function getSellerListings(ownerId: string): Promise<SellerListing[]> {
  if (!isFirebaseConfigured || !db) {
    return [];
  }

  const snapshot = await getDocs(query(collection(db, "properties"), where("ownerId", "==", ownerId)));
  return snapshot.docs.map((item) => {
    const data = item.data();
    // Worked out afresh rather than read from `qualityScore`: listings saved
    // before the one score (A2) still carry the old formula's number.
    const score = scoreInputFromDoc(data);
    return {
      id: item.id,
      propertyId: data.propertyId ?? item.id,
      title: data.title ?? "Untitled property",
      price: formatListingPrice(data.price, data.listingType),
      status: (data.status as ListingLifecycleStatus) ?? "Draft",
      views: Number(data.views ?? 0),
      location: data.location ?? "South Africa",
      type: data.type ?? "House",
      listingType: (data.listingType as "sale" | "rent") ?? "sale",
      leaseTerm: data.leaseTerm,
      depositRequired: data.depositRequired,
      furnishedStatus: data.furnishedStatus,
      beds: Number(data.beds ?? 0),
      baths: Number(data.baths ?? 0),
      erfSizeSqm: data.erfSizeSqm ? Number(data.erfSizeSqm) : undefined,
      floorSizeSqm: data.floorSizeSqm ? Number(data.floorSizeSqm) : undefined,
      features: Array.isArray(data.features) ? data.features : [],
      qualityScore: listingScore(score).score,
      image: data.image ?? "",
      createdAt: data.createdAt?.toDate?.()?.toISOString(),
      moderationFeedback: typeof data.moderationFeedback === "string" && data.moderationFeedback ? data.moderationFeedback : undefined,
      // Stored as display text ("R 1 250 000"); the digits are the number.
      numericPrice: Number(String(data.price ?? "").replace(/[^0-9]/g, "")) || undefined,
      city: typeof data.city === "string" ? data.city : undefined,
      publishedAt: data.publishedAt?.toDate?.()?.toISOString(),
      photoCount: score.photoCount,
      hasFloorPlan: score.hasFloorPlan,
      hasTour: score.hasTour,
      hasShowDay: score.hasShowDay,
      descriptionLength: score.descriptionLength,
      hasTrueCost: score.hasTrueCost,
      hasBackup: score.hasBackup,
      pausedBy: asPausedBy(data.pausedBy),
      pausedAt: isoOf(data.pausedAt),
      waitingFor: asWaitingFor(data.waitingFor),
      pausedFrom: data.pausedFrom === "Published" || data.pausedFrom === "Under offer" ? data.pausedFrom : undefined,
      archivedReason: asArchivedReason(data.archivedReason),
      withdrawnAt: isoOf(data.withdrawnAt),
      mandateType: data.mandateType === "sole" || data.mandateType === "open" ? data.mandateType : undefined,
      disclosureSignedOn: typeof data.disclosureSignedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.disclosureSignedOn) ? data.disclosureSignedOn : undefined,
    };
  });
}

/**
 * Records the agent's mandate on one of their listings (PLAN.md F3). Only
 * these fields and updatedAt change; agents may update listings under the
 * existing properties rule. Nothing about it is public.
 */
export async function setListingMandate(
  listingId: string,
  mandate: { mandateType: MandateType; disclosureSignedOn: string },
): Promise<void> {
  if (!isFirebaseConfigured || !db) throw new Error("Firebase database is not configured.");
  await updateDoc(doc(db, "properties", listingId), {
    mandateType: mandate.mandateType,
    disclosureSignedOn: mandate.disclosureSignedOn,
    updatedAt: serverTimestamp(),
  });
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * The listing fields the owner fills in through the wizard. Shared by create
 * and edit, so an edited listing is stored exactly as a new one would be.
 */
function editableListingFields(formData: ListingFormData, status: ListingLifecycleStatus) {
  const photos = formData.photos ?? [];
  const image = photos[0]?.url ?? formData.image;
  const gallery = photos.length > 0 ? photos.map((photo) => photo.url) : formData.gallery ?? (image ? [image] : []);
  // Only fields firestore.rules lets the browser write (item 2.7): not the
  // score or the star rating, which are the server's.
  return {
    title: formData.title,
    slug: slugify(formData.title),
    location: formData.location,
    city: formData.city ?? "",
    province: formData.province ?? "",
    price: formData.price,
    listingType: formData.listingType ?? "sale",
    // Rental terms belong to rentals only.
    leaseTerm: formData.listingType === "rent" ? formData.leaseTerm ?? "" : "",
    depositRequired: formData.listingType === "rent" ? formData.depositRequired ?? "" : "",
    furnishedStatus: formData.listingType === "rent" ? formData.furnishedStatus ?? "" : "",
    monthlyLevy: formData.monthlyLevy ?? "",
    ratesAndTaxes: formData.ratesAndTaxes ?? "",
    type: formData.type,
    // null = not answered yet (a draft), which is not the same as none.
    beds: formData.beds ?? null,
    baths: formData.baths ?? null,
    parking: formData.parking ?? null,
    erfSizeSqm: formData.erfSizeSqm ?? 0,
    floorSizeSqm: formData.floorSizeSqm ?? 0,
    features: formData.features ?? [],
    description: formData.description,
    image,
    gallery,
    floorPlanUrl: formData.floorPlan?.url ?? "",
    // Only a link the listing page can actually use is stored.
    virtualTourUrl: parseTourUrl(formData.virtualTourUrl)?.url ?? "",
    onShow: formData.onShow?.isoDate
      ? {
          isoDate: formData.onShow.isoDate,
          time: formData.onShow.time,
          directionsNote: formData.onShow.directionsNote ?? "",
        }
      : null,
    // What each photo measured when it passed the checks, for moderators.
    photoChecks: photos.map((photo) => ({ url: photo.url, width: photo.width, height: photo.height, ...photo.checks })),
    category: formData.type ? `${formData.type} listing` : "",
    // `tag` is the marketing label shown on a card; `status` is the lifecycle.
    // It used to be "Under Review" / "New listing" here, which nothing replaced
    // once the home was approved, so buyers saw it on live homes.
    tag: "",
    area: formData.floorSizeSqm ? `${formData.floorSizeSqm} m²` : "",
    status,
  };
}

/**
 * Files a new listing as a draft. Sending it for review is the server's move
 * (PUT /api/listings/[id]/status { move: "submit" }, lister console A3).
 */
export async function createSellerListing(formData: ListingFormData): Promise<{ id: string; physicalPropertyId: string }> {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase database is not configured.");
  }

  const photos = formData.photos ?? [];
  const status: ListingLifecycleStatus = "Draft";

  // The physical property (size, rooms, location) and the listing that points
  // at it are written in one batch. The physical record used to be saved on
  // its own first, so a listing write that then failed left it behind with
  // nothing referencing it (the "physical properties with no listing" finding).
  const physicalPropertyRef = doc(collection(db, "physical_properties"));
  const batch = writeBatch(db);
  batch.set(physicalPropertyRef, {
    // Carry ownership onto the physical entity too, so security rules can scope
    // it to the person who created it rather than leaving it world-writable.
    ownerId: formData.ownerId,
    erfSizeSqm: formData.erfSizeSqm ?? 0,
    floorSizeSqm: formData.floorSizeSqm ?? 0,
    bedrooms: formData.beds ?? null,
    bathrooms: formData.baths ?? null,
    parkingSpaces: formData.parking ?? null,
    propertyType: formData.type,
    location: formData.location,
    city: formData.city ?? "",
    province: formData.province ?? "",
    createdAt: serverTimestamp(),
  });

  // The listing, in the same batch with its photo fingerprints, so a listing
  // can never exist without them (its photos would then escape duplicate
  // detection) or vice versa.
  const listing = doc(collection(db, "properties"));
  batch.set(listing, {
    propertyId: physicalPropertyRef.id,
    ownerId: formData.ownerId,
    // No ownerEmail (audit item 1.5): a published listing is readable by
    // anyone, so the owner's address must not be on it. Buyers reach the owner
    // through the enquiry buttons, which the server e-mails; admins see the
    // address through /api/admin/listing-seller.
    // Who a buyer contacts about this listing. The creator is the contact, so
    // it starts as the owner. It only resolves to a callable practitioner once
    // that account is a registered agent — a private seller's listing correctly
    // shows no phone number rather than someone else's.
    agentId: formData.ownerId,
    ...editableListingFields(formData, status),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  addPhotoFingerprints(batch, listing.id, formData.ownerId, photos);
  await batch.commit();

  return { id: listing.id, physicalPropertyId: physicalPropertyRef.id };
}

export async function updateListingStatus(listingId: string, status: ListingLifecycleStatus): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase database is not configured.");
  }

  await updateDoc(doc(db, "properties", listingId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

/** Statuses an owner may no longer edit: the home is gone or the listing is closed. */
export const CLOSED_LISTING_STATUSES: readonly ListingLifecycleStatus[] = ["Sold", "Rented", "Archived"];

export type ListingForEdit = {
  form: ListingFormData;
  status: ListingLifecycleStatus;
  /** The physical_properties document holding the home's specs, if any. */
  physicalPropertyId: string | null;
  /** Photos already saved with fingerprints; only new ones get fingerprinted on save. */
  existingPhotoIds: string[];
  moderationFeedback?: string;
  /** Why it is paused or archived, for its status words. */
  pausedBy?: PausedBy;
  /** When it was paused (ISO): a lister's own pause goes straight back within 30 days. */
  pausedAt?: string;
  archivedReason?: ArchivedReason;
  /** What an approved listing waits for (lister console A3). */
  waitingFor?: WaitingFor;
};

/**
 * Loads one of the account's own listings back into the wizard's shape.
 * Photos are rebuilt from the gallery, their fingerprints (id + hash) and the
 * measurements stored when they were checked. A photo without a fingerprint
 * (older listings) keeps an empty hash and is simply not re-registered.
 */
export async function loadListingForEdit(listingId: string, uid: string): Promise<ListingForEdit> {
  if (!isFirebaseConfigured || !db) throw new Error("Firebase database is not configured.");
  const snapshot = await getDoc(doc(db, "properties", listingId));
  if (!snapshot.exists()) throw new Error("This listing no longer exists.");
  const data = snapshot.data();
  if (data.ownerId !== uid) throw new Error("This listing isn't one of yours, so you can't edit it.");

  const fingerprints = await getDocs(query(collection(db, "photo_fingerprints"), where("listingId", "==", listingId)));
  const hashById = new Map(fingerprints.docs.map((item) => [item.id, String(item.data().hash ?? "")]));
  const checksByUrl = new Map<string, Record<string, unknown>>(
    (Array.isArray(data.photoChecks) ? data.photoChecks : []).map((check: Record<string, unknown>) => [String(check.url), check]),
  );
  const urls: string[] = Array.isArray(data.gallery) && data.gallery.length ? data.gallery : data.image ? [data.image] : [];
  const existingPhotoIds: string[] = [];
  const photos: ListingPhoto[] = urls.map((url) => {
    const storagePath = storagePathFromDownloadUrl(url);
    const fileId = storagePath.split("/").pop()?.replace(/\.jpg$/, "") ?? "";
    const id = fileId || url;
    if (hashById.has(id)) existingPhotoIds.push(id);
    const check = checksByUrl.get(url) ?? {};
    return {
      id,
      url,
      storagePath,
      hash: hashById.get(id) ?? "",
      width: Number(check.width ?? 0),
      height: Number(check.height ?? 0),
      checks: {
        sharpness: Number(check.sharpness ?? 0),
        screenshotScore: Number(check.screenshotScore ?? 0),
        ...(typeof check.cameraMake === "string" ? { cameraMake: check.cameraMake } : {}),
        ...(typeof check.cameraModel === "string" ? { cameraModel: check.cameraModel } : {}),
      },
    };
  });

  // Stored as "Suburb, City, Province"; the suburb has no field of its own.
  const parts = String(data.location ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const suburb = parts.length >= 3 ? parts[0] : "";
  const floorPlanUrl = typeof data.floorPlanUrl === "string" ? data.floorPlanUrl : "";

  return {
    status: (data.status as ListingLifecycleStatus) ?? "Draft",
    physicalPropertyId: typeof data.propertyId === "string" && data.propertyId ? data.propertyId : null,
    existingPhotoIds,
    moderationFeedback: typeof data.moderationFeedback === "string" && data.moderationFeedback ? data.moderationFeedback : undefined,
    pausedBy: asPausedBy(data.pausedBy),
    pausedAt: isoOf(data.pausedAt),
    archivedReason: asArchivedReason(data.archivedReason),
    waitingFor: asWaitingFor(data.waitingFor),
    form: {
      ownerId: uid,
      title: data.title ?? "",
      location: data.location ?? "",
      suburb,
      city: data.city ?? "",
      province: data.province ?? "",
      price: data.price ?? "",
      type: data.type ?? "",
      listingType: data.listingType === "rent" ? "rent" : "sale",
      leaseTerm: data.leaseTerm ?? "",
      depositRequired: data.depositRequired ?? "",
      furnishedStatus: data.furnishedStatus ?? "",
      beds: data.beds == null ? undefined : Number(data.beds),
      baths: data.baths == null ? undefined : Number(data.baths),
      parking: data.parking == null ? undefined : Number(data.parking),
      erfSizeSqm: data.erfSizeSqm ? Number(data.erfSizeSqm) : undefined,
      floorSizeSqm: data.floorSizeSqm ? Number(data.floorSizeSqm) : undefined,
      monthlyLevy: data.monthlyLevy ?? "",
      ratesAndTaxes: data.ratesAndTaxes ?? "",
      features: Array.isArray(data.features) ? data.features : [],
      description: data.description ?? "",
      image: urls[0] ?? "",
      gallery: [],
      photos,
      floorPlan: floorPlanUrl
        ? {
            url: floorPlanUrl,
            storagePath: storagePathFromDownloadUrl(floorPlanUrl),
            contentType: /\.pdf$/i.test(storagePathFromDownloadUrl(floorPlanUrl)) ? "application/pdf" : "image/jpeg",
            name: "Current floor plan",
          }
        : undefined,
      onShow: data.onShow?.isoDate
        ? { isoDate: data.onShow.isoDate, time: data.onShow.time ?? "", directionsNote: data.onShow.directionsNote ?? "" }
        : undefined,
      virtualTourUrl: data.virtualTourUrl ?? "",
      status: (data.status as ListingLifecycleStatus) ?? "Draft",
    },
  };
}

/**
 * Saves the owner's edits. The caller picks the resulting status: a draft
 * (which the wizard then sends for review through the server), or an agent's
 * or admin's edit keeping the listing's status. Only photos added in this
 * edit get fingerprints; they commit in one batch with the listing.
 */
export async function updateSellerListing(
  listingId: string,
  edit: Pick<ListingForEdit, "physicalPropertyId" | "existingPhotoIds"> & { form?: Pick<ListingFormData, "photos" | "floorPlan" | "title"> },
  formData: ListingFormData,
  status: ListingLifecycleStatus,
): Promise<void> {
  if (!isFirebaseConfigured || !db) throw new Error("Firebase database is not configured.");
  const photos = formData.photos ?? [];
  const { slug, ...fields } = editableListingFields(formData, status);
  const batch = writeBatch(db);
  batch.update(doc(db, "properties", listingId), {
    ...fields,
    // The public address follows a new title. With the title unchanged, the
    // stored address stays: a copy's has its own ending (lib/listing-slug.ts).
    ...(edit.form && slugify(edit.form.title) === slug ? {} : { slug }),
    // Listings filed before item 1.5 carry the owner's e-mail address in
    // public view; the next edit removes it.
    ownerEmail: deleteField(),
    updatedAt: serverTimestamp(),
  });
  const known = new Set(edit.existingPhotoIds);
  addPhotoFingerprints(batch, listingId, formData.ownerId, photos.filter((photo) => !known.has(photo.id) && photo.hash));
  await batch.commit();

  // Photos and a floor plan taken off the listing are deleted from storage now
  // that the listing no longer points at them (storage.rules lets the owner).
  // Best effort: the nightly clean-up catches anything left behind.
  if (edit.form && storage) {
    const kept = new Set([...photos.map((p) => p.storagePath), formData.floorPlan?.storagePath].filter(Boolean));
    const removed = [...(edit.form.photos ?? []).map((p) => p.storagePath), edit.form.floorPlan?.storagePath]
      .filter((p): p is string => Boolean(p) && /^(listing-photos|floor-plans)\/[^/]+\/[^/]+$/.test(p as string) && !kept.has(p as string));
    const bucket = storage;
    await Promise.all(
      removed.map((path) =>
        deleteObject(ref(bucket, path)).catch((error) => console.warn("[listing edit] old file not deleted:", path, error)),
      ),
    );
  }

  // The specs are copied onto the physical record as on create. Nothing reads
  // them back yet, so a failure here must not undo the saved edit.
  if (edit.physicalPropertyId) {
    try {
      await updateDoc(doc(db, "physical_properties", edit.physicalPropertyId), {
        erfSizeSqm: formData.erfSizeSqm ?? 0,
        floorSizeSqm: formData.floorSizeSqm ?? 0,
        bedrooms: formData.beds ?? null,
        bathrooms: formData.baths ?? null,
        parkingSpaces: formData.parking ?? null,
        propertyType: formData.type,
        location: formData.location,
        city: formData.city ?? "",
        province: formData.province ?? "",
      });
    } catch (error) {
      console.warn("[listing edit] physical property not updated:", error);
    }
  }
}
