// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { randomUUID } from "node:crypto";

import { FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

import { copyFields, copyRefusal, isOwnFile, photosToCopy, physicalRecordOf } from "@/lib/listing-copy";
import { listingScore, scoreInputFromDoc } from "@/lib/listing-score";
import { copySlug } from "@/lib/listing-slug";
import { downloadUrlFor, parseDownloadUrl } from "@/lib/storage-urls";
import { MAX_LISTING_PHOTOS } from "@/lib/types/domain";

import { adminApp, adminDb } from "./firebase-admin";
import { type Caller, ownListing, SaleError } from "./sales";
import { bucketName } from "./storage-cleanup";

/**
 * Copy as new listing (lister console design 6.7): a new draft with the
 * original's details and copies of its photos and floor plan, for the
 * original's owner. The original is not touched. See lib/listing-copy.ts for
 * what a copy keeps.
 *
 * Who may copy: whoever may start a listing today (`mayStartListing()` in
 * firestore.rules): a developer account, or an agent whose practitioner
 * record is verified. Private sellers start listing once their package is
 * paid (decision 14, A3).
 *
 * The files are copied in Storage with the Admin SDK, each with a fresh
 * download token, and get photo fingerprints of their own so the copy's photos
 * are known to the duplicate check (which skips the owner's own listings). A
 * file that fails to copy is left out of the copy: photos can be added in the
 * wizard, where the copy opens.
 */

const FORBIDDEN = "Only the listing's own agent or seller can copy it.";
const NOT_YET_PRIVATE = "Copying a listing opens once your package is paid. Online payment is on its way.";
const NOT_YET_AGENT = "Copying a listing opens once your practitioner record is verified.";

async function mayCopy(caller: Caller): Promise<void> {
  if (caller.developer) return;
  if (caller.role === "agent") {
    const practitioner = await adminDb().doc(`practitioners/${caller.uid}`).get();
    if (practitioner.get("status") === "verified") return;
    throw new SaleError(NOT_YET_AGENT, 403);
  }
  throw new SaleError(NOT_YET_PRIVATE, 403);
}

type CopiedFile = { oldUrl: string; oldId: string; id: string; url: string };

/** Copies one of the owner's stored files; null when it isn't theirs or the copy failed. */
async function copyFile(url: unknown, ownerId: string): Promise<CopiedFile | null> {
  const at = parseDownloadUrl(url);
  if (!at || at.bucket !== bucketName() || !isOwnFile(at.path, ownerId)) return null;
  const [folder, , file] = at.path.split("/");
  const ext = file.split(".").pop() ?? "jpg";
  const id = randomUUID();
  const path = `${folder}/${ownerId}/${id}.${ext}`;
  const token = randomUUID();
  try {
    const bucket = getStorage(adminApp()!).bucket(at.bucket);
    await bucket.file(at.path).copy(bucket.file(path));
    await bucket.file(path).setMetadata({ metadata: { firebaseStorageDownloadTokens: token } });
  } catch (error) {
    console.warn("[listings/copy] a file wasn't copied:", at.path, error);
    return null;
  }
  return { oldUrl: url as string, oldId: file.replace(/\.[a-z0-9]+$/, ""), id, url: downloadUrlFor(at, path, token) };
}

export async function copyListing(caller: Caller, listingId: string): Promise<{ id: string }> {
  const { data } = await ownListing(caller, listingId, FORBIDDEN);
  // Admins may act on any listing elsewhere; a copy is only ever the owner's own.
  if (data.ownerId !== caller.uid) throw new SaleError(FORBIDDEN, 403);
  const refusal = copyRefusal(data);
  if (refusal) throw new SaleError(refusal, 409);
  await mayCopy(caller);

  const db = adminDb();
  const ownerId = caller.uid;
  const newRef = db.collection("properties").doc();
  // Its own physical record, so editing the copy never rewrites the original's.
  const physicalRef = db.collection("physical_properties").doc();

  // Photos in their order (the first is the cover), then the floor plan.
  const urls = photosToCopy(data, MAX_LISTING_PHOTOS);
  const photos = (await Promise.all(urls.map((url) => copyFile(url, ownerId)))).filter((f): f is CopiedFile => f !== null);
  const floorPlan = data.floorPlanUrl ? await copyFile(data.floorPlanUrl, ownerId) : null;

  // Each copied photo's checks and fingerprint, under its new address and id.
  const newUrlOf = new Map(photos.map((p) => [p.oldUrl, p.url]));
  const photoChecks = (Array.isArray(data.photoChecks) ? data.photoChecks : [])
    .filter((check: Record<string, unknown>) => newUrlOf.has(String(check.url)))
    .map((check: Record<string, unknown>) => ({ ...check, url: newUrlOf.get(String(check.url)) }));
  const fingerprints = await Promise.all(photos.map((p) => db.doc(`photo_fingerprints/${p.oldId}`).get()));

  const gallery = photos.map((p) => p.url);
  const listing = {
    ...copyFields(data),
    propertyId: physicalRef.id,
    ownerId,
    // Shown to moderators, so a copy of a listing is reviewed knowing where it came from.
    copiedFrom: listingId,
    status: "Draft",
    slug: copySlug(data.slug, listingId, newRef.id),
    image: gallery[0] ?? "",
    gallery,
    floorPlanUrl: floorPlan?.url ?? "",
    photoChecks,
    onShow: null,
  };
  const batch = db.batch();
  batch.set(physicalRef, { ...physicalRecordOf(data, ownerId), createdAt: FieldValue.serverTimestamp() });
  batch.set(newRef, {
    ...listing,
    qualityScore: listingScore(scoreInputFromDoc(listing)).score,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  photos.forEach((photo, i) => {
    const old = fingerprints[i];
    if (!old.exists) return;
    batch.set(db.doc(`photo_fingerprints/${photo.id}`), {
      hash: old.get("hash"),
      bands: old.get("bands"),
      ownerId,
      listingId: newRef.id,
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  batch.create(db.collection("audit_logs").doc(), {
    actorId: caller.uid,
    actorEmail: caller.email ?? "unknown",
    action: "listing.copy",
    resource: `properties/${newRef.id}`,
    details: `Copied from properties/${listingId} as a new draft, with ${photos.length} of ${urls.length} photos${data.floorPlanUrl ? (floorPlan ? " and the floor plan" : "; the floor plan wasn't copied") : ""}.`,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return { id: newRef.id };
}
