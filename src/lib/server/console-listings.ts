// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { ACTION_STATUS, NOTE_REQUIRED, allowedActions, titleConfirmed, type ListingAction } from "@/lib/console-listings";
import { lastDays } from "@/lib/listing-stats";
import { approvalMessage } from "@/lib/moderation-decisions";

import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import { listAllUsers, toMillis } from "./console-data";
import { adminAuth, adminDb } from "./firebase-admin";
import { decideListing } from "./moderation-decision";
import { publishCoveredAfter } from "./payments";

/*
  Console part 4c, Listings (design 2026-12-07-console-management-design.md):
  every listing, with the controls to review, pause, archive, restore, mark as
  an example or delete it. Review decisions go through the same function as
  /admin/moderation (moderation-decision.ts), plan check included. Every
  change is recorded in console_events and audit_logs.
*/

export class ListingActionError extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

/** Listings store their price as display text ("R 45,000"); older ones may hold a number. */
const priceText = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" && v > 0 ? `R ${v.toLocaleString("en-ZA")}` : null;

const iso = (v: unknown) => {
  const ms = toMillis(v);
  return ms === null ? null : new Date(ms).toISOString();
};

function validId(id: unknown): string {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new ListingActionError("That listing was not found.", 404);
  return id;
}

export async function listListings() {
  const [snap, users] = await Promise.all([
    adminDb().collection("properties").select("title", "slug", "status", "ownerId", "city", "location", "price", "listingType", "example", "createdAt", "updatedAt", "publishedAt").limit(5000).get(),
    listAllUsers(),
  ]);
  const emailOf = new Map(users.map((u) => [u.uid, u.email ?? null]));
  const rows = snap.docs.map((d) => {
    const x = d.data();
    const ownerId = typeof x.ownerId === "string" ? x.ownerId : null;
    return {
      id: d.id,
      title: String(x.title ?? "Untitled"),
      slug: typeof x.slug === "string" ? x.slug : null,
      status: String(x.status ?? "Draft"),
      ownerId,
      ownerEmail: ownerId ? (emailOf.get(ownerId) ?? null) : null,
      place: typeof x.city === "string" && x.city ? x.city : typeof x.location === "string" ? x.location : null,
      price: priceText(x.price),
      listingType: x.listingType === "rent" ? "rent" : "sale",
      example: x.example === true,
      createdAt: iso(x.createdAt),
      updatedAt: iso(x.updatedAt),
      publishedAt: iso(x.publishedAt),
    };
  });
  rows.sort((a, b) => Number(b.status === "Submitted") - Number(a.status === "Submitted") || (b.updatedAt ?? b.createdAt ?? "").localeCompare(a.updatedAt ?? a.createdAt ?? ""));
  const byStatus: Record<string, number> = {};
  for (const r of rows) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
  return { rows, byStatus, total: rows.length, capped: snap.size >= 5000 };
}

/** One listing: its details, the last 30 days' stats, enquiries and applications, and what may be done. */
export async function listingDetail(rawId: unknown) {
  const id = validId(rawId);
  const snap = await adminDb().doc(`properties/${id}`).get();
  if (!snap.exists) throw new ListingActionError("That listing was not found.", 404);
  const x = snap.data()!;
  const days = new Set(lastDays(30));
  const [stats, enquiries, applications, owner] = await Promise.all([
    adminDb().collection("listing_stats").where("listingId", "==", id).select("date", "views", "saves", "contactClicks").get(),
    adminDb().collection("inquiries").where("propertyId", "==", id).count().get(),
    adminDb().collection("applications").where("propertyId", "==", id).count().get(),
    typeof x.ownerId === "string" ? adminAuth().getUser(x.ownerId).catch(() => null) : Promise.resolve(null),
  ]);
  const last30 = { views: 0, saves: 0, contactClicks: 0 };
  const allTime = { views: 0, saves: 0, contactClicks: 0 };
  for (const d of stats.docs) {
    const add = (t: typeof last30) => {
      t.views += Number(d.get("views") ?? 0);
      t.saves += Number(d.get("saves") ?? 0);
      t.contactClicks += Number(d.get("contactClicks") ?? 0);
    };
    add(allTime);
    if (days.has(String(d.get("date")))) add(last30);
  }
  const status = String(x.status ?? "Draft");
  return {
    id,
    title: String(x.title ?? "Untitled"),
    slug: typeof x.slug === "string" ? x.slug : null,
    status,
    example: x.example === true,
    listingType: x.listingType === "rent" ? "rent" : "sale",
    price: priceText(x.price),
    place: typeof x.city === "string" ? x.city : typeof x.location === "string" ? x.location : null,
    owner: owner ? { uid: owner.uid, email: owner.email ?? null, role: (owner.customClaims?.role as string | undefined) ?? null } : null,
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
    publishedAt: iso(x.publishedAt),
    moderationFeedback: typeof x.moderationFeedback === "string" && x.moderationFeedback ? x.moderationFeedback : null,
    stats: { last30, allTime, days: stats.size },
    enquiries: enquiries.data().count,
    applications: applications.data().count,
    actions: allowedActions(status),
  };
}

async function record(caller: ConsoleCaller, id: string, action: string, summary: string, details: Record<string, unknown> = {}) {
  await recordConsoleEvent(caller, `listings.${action}`, summary, { listingId: id, ...details });
  await adminDb().collection("audit_logs").add({
    actorId: caller.uid,
    actorEmail: caller.email ?? "unknown",
    action: `listing.${action}`,
    resource: `properties/${id}`,
    details: summary,
    createdAt: FieldValue.serverTimestamp(),
  });
}

/** A status action from allowedActions(). Review decisions go through the shared moderation decision. */
export async function actOnListing(rawId: unknown, action: ListingAction, rawNote: unknown, caller: ConsoleCaller): Promise<string> {
  const id = validId(rawId);
  const note = typeof rawNote === "string" ? rawNote.trim().slice(0, 2000) : "";
  if (NOTE_REQUIRED.has(action) && !note) throw new ListingActionError("Write a note for the owner: they see it in their portal.");

  if (action === "approve" || action === "needsChanges" || action === "reject") {
    const decision = action === "approve" ? "Approved" : action === "needsChanges" ? "Needs changes" : "Rejected";
    const { status, waitingFor } = await decideListing(id, decision, note, caller);
    await recordConsoleEvent(caller, "listings.review", `Reviewed a listing: ${decision}`, { listingId: id, decision, waitingFor });
    return action === "approve" ? approvalMessage(waitingFor) : `Done: the listing is ${status.toLowerCase()} and the owner sees your note.`;
  }

  const ref = adminDb().doc(`properties/${id}`);
  const target = ACTION_STATUS[action];
  const changed = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ListingActionError("That listing was not found.", 404);
    const status = String(snap.get("status") ?? "Draft");
    if (!allowedActions(status).includes(action)) throw new ListingActionError(`A listing that is ${status} can't be changed that way. Refresh.`, 409);
    // Who paused or archived it decides what the lister may do next and the
    // words they see (lib/listing-labels.ts): a moderator's pause is never
    // lifted by the lister, and an archive here reads "Not approved".
    const reasons =
      target === "Paused"
        ? { pausedBy: "moderator", pausedAt: new Date().toISOString(), pausedFrom: FieldValue.delete() }
        : {
            pausedBy: FieldValue.delete(),
            pausedAt: FieldValue.delete(),
            pausedFrom: FieldValue.delete(),
            ...(target === "Archived" ? { archivedReason: "rejected" } : { archivedReason: FieldValue.delete(), withdrawnAt: FieldValue.delete() }),
          };
    tx.update(ref, {
      status: target,
      ...reasons,
      moderatedBy: caller.uid,
      moderatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      ...(note ? { moderationFeedback: note } : {}),
    });
    return { title: String(snap.get("title") ?? "a listing"), ownerId: String(snap.get("ownerId") ?? ""), wasLive: status === "Published" || status === "Under offer" };
  });
  const { title } = changed;
  // Taking a live listing out frees room on the owner's plan: a listing waiting for it goes live now.
  if (changed.wasLive) await publishCoveredAfter(changed.ownerId, caller);
  await record(caller, id, action, `${target === "Paused" ? "Took" : "Moved"} "${title.slice(0, 80)}" ${target === "Paused" ? "out of search" : `to ${target}`}${note ? `. Note: ${note}` : ""}`);
  return target === "Paused" ? "Taken out of search. The owner sees your note." : `Moved to ${target}.`;
}

export async function setExample(rawId: unknown, example: boolean, caller: ConsoleCaller): Promise<string> {
  const id = validId(rawId);
  const ref = adminDb().doc(`properties/${id}`);
  const snap = await ref.get();
  if (!snap.exists) throw new ListingActionError("That listing was not found.", 404);
  await ref.update({ example, updatedAt: FieldValue.serverTimestamp() });
  await record(caller, id, example ? "markExample" : "unmarkExample", `${example ? "Marked" : "Unmarked"} "${String(snap.get("title") ?? "").slice(0, 80)}" as an example home`);
  return example ? "Marked as an example home: it says so and takes no enquiries." : "No longer an example home.";
}

/**
 * Deletes a listing, confirmed by typing its title: the listing, its photo
 * fingerprints and its daily stats, and its home record if no other listing
 * uses it. Enquiries and applications about it stay: they are the buyers'
 * records. Its files are removed by the nightly clean-up once nothing refers to them.
 */
export async function deleteListing(rawId: unknown, typed: unknown, caller: ConsoleCaller): Promise<string> {
  const id = validId(rawId);
  const ref = adminDb().doc(`properties/${id}`);
  const snap = await ref.get();
  if (!snap.exists) throw new ListingActionError("That listing was not found.", 404);
  const title = String(snap.get("title") ?? "");
  if (!titleConfirmed(typed, title)) throw new ListingActionError("Type the listing's title exactly to confirm.");

  const db = adminDb();
  const [fingerprints, stats] = await Promise.all([
    db.collection("photo_fingerprints").where("listingId", "==", id).select().get(),
    db.collection("listing_stats").where("listingId", "==", id).select().get(),
  ]);
  const doomed = [...fingerprints.docs.map((d) => d.ref), ...stats.docs.map((d) => d.ref)];
  const propertyId = snap.get("propertyId");
  if (typeof propertyId === "string" && propertyId) {
    const others = await db.collection("properties").where("propertyId", "==", propertyId).select().limit(2).get();
    if (others.docs.every((d) => d.id === id)) doomed.push(db.doc(`physical_properties/${propertyId}`));
  }
  for (let i = 0; i < doomed.length; i += 400) {
    const batch = db.batch();
    doomed.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
  await ref.delete();
  await record(caller, id, "delete", `Deleted the listing "${title.slice(0, 80)}" (${fingerprints.size} photo fingerprint(s), ${stats.size} day(s) of stats)`);
  return `Deleted "${title}".`;
}
