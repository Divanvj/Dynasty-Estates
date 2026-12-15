// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue, Timestamp } from "firebase-admin/firestore";

import type { PlanScope } from "@/lib/agent-plans";
import { asArchivedReason, asPausedBy, asWaitingFor, type ArchivedReason, type PausedBy, type WaitingFor } from "@/lib/listing-labels";
import { formatDate } from "@/lib/formatters";
import { LISTING_ID_PATTERN } from "@/lib/listing-stats";
import { asCoverRecord, coverState, coverWords, GRACE_DAYS, isBillStatus, packageBill, settleCover, startCover, type BillItem, type BillStatus, type CoverRecord } from "@/lib/payments";
import { agentPlans, listingPackages } from "@/lib/pricing";

import { AGENT_PLANS, countedOwners, liveCountFor, planScopeFor, readPlanCover, setAgentPlan } from "./agent-plans";

import { adminDb } from "./firebase-admin";

export { readPlanCover };

/*
  Payment cover on the server (lister console A3, design section 6.10). The
  rules are pure, in lib/payments.ts; this file reads and writes the records.

  - `packages/{listingId}`: a private listing's package. Only the server writes
    it, and the rules let no client read it (the lister reads it through
    /api/account/payments).
  - `agent_plans/{uid}`: an agent's plan, extended with the same cover fields.

  A listing goes live only when a moderator has approved it and its cover
  covers it: decideListing for a fresh approval, publishCovered for every
  listing that waits (Approved, or paused for payment).
*/

export const PACKAGES = "packages";

export class PaymentError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

type Caller = { uid: string; email: string | null };

export type StoredPackage = CoverRecord & { ownerId: string; listingId: string };

export async function readPackage(listingId: string): Promise<StoredPackage | null> {
  const data = (await adminDb().doc(`${PACKAGES}/${listingId}`).get()).data();
  if (!data || !isBillStatus(data.status)) return null;
  return { ...asCoverRecord(data), ownerId: String(data.ownerId ?? ""), listingId };
}

export type PackageView = {
  item: BillItem | null;
  /** The package's name ("Sell 90"), or "" for none. */
  name: string;
  status: BillStatus;
  label: string;
  next: string;
  endsAt: string | null;
};

/** A listing's package as its owner sees it; null when there is none or it isn't theirs. */
export async function packageViewFor(listingId: string, ownerUid: string, now = new Date()): Promise<PackageView | null> {
  const pkg = await readPackage(listingId);
  if (!pkg || pkg.ownerId !== ownerUid) return null;
  const state = coverState(pkg, now);
  const words = coverWords(state, formatDate, pkg.item?.kind);
  const name = pkg.item?.kind === "package" ? (listingPackages.find((p) => p.id === (pkg.item as { packageId: string }).packageId)?.name ?? "") : "";
  return { item: pkg.item, name, status: pkg.status, label: words.label, next: words.next, endsAt: state.endsAt };
}

/** What a bill is for, in words: "Sell 90", "Team plan, 3 months". */
/** A plan recorded before payments has nothing itemised: pass its planId to name the plan itself. */
export function billItemName(item: BillItem | null, planId?: string | null): string {
  if (!item && planId) return `${agentPlans.find((p) => p.id === planId)?.name ?? planId} plan`;
  if (!item) return "Nothing billed yet";
  if (item.kind === "package") return listingPackages.find((p) => p.id === item.packageId)?.name ?? item.packageId;
  if (item.kind === "extension") return `Extension, ${item.days} days`;
  const plan = agentPlans.find((p) => p.id === item.planId)?.name ?? item.planId;
  return `${plan} plan, ${item.months} ${item.months === 1 ? "month" : "months"}`;
}

/** One bill as its lister sees it (components/payment-panel.tsx). File paths stay on the server. */
export type PaymentPanelData = {
  kind: "package" | "plan";
  /** The listing id (packages) or the agent's uid (plans): what proof of payment is sent for. */
  id: string;
  item: BillItem | null;
  itemName: string;
  amountZAR: number | null;
  status: BillStatus;
  phase: string;
  label: string;
  next: string;
  endsAt: string | null;
  clearingUntil: string | null;
  proofs: Array<{ name: string; at: string }>;
  /** A bill still open: proof of payment can be sent. */
  canUpload: boolean;
};

function panelFor(kind: "package" | "plan", id: string, record: CoverRecord, proofs: unknown, now: Date): PaymentPanelData {
  const state = coverState(record, now);
  const words = coverWords(state, formatDate, record.item?.kind);
  return {
    kind,
    id,
    item: record.item,
    itemName: billItemName(record.item, record.planId),
    amountZAR: record.item?.amountZAR ?? null,
    status: record.status,
    phase: state.phase,
    label: words.label,
    next: words.next,
    endsAt: state.endsAt,
    clearingUntil: record.clearingUntil,
    proofs: (Array.isArray(proofs) ? proofs : [])
      .filter((p): p is { name: string; at: string } => !!p && typeof p === "object" && typeof (p as { name?: unknown }).name === "string")
      .map((p) => ({ name: p.name, at: String(p.at ?? "") })),
    canUpload: record.item !== null && (record.status === "not_paid" || record.status === "invoice_sent" || record.status === "proof_uploaded"),
  };
}

export type AccountPayments = {
  needsPackage: boolean;
  /** Agents on a plan: the plan in force, its room, and the agent's own bill (null for none, or an agency member's). */
  plan: { planName: string; limit: number | null; live: number; agency: boolean; bill: PaymentPanelData | null } | null;
  /** One per private listing with a package, sold, let or withdrawn ones last. */
  packages: Array<
    PaymentPanelData & { listingId: string; title: string; listingStatus: string; waitingFor: WaitingFor | null; pausedBy: PausedBy | null; archivedReason: ArchivedReason | null }
  >;
};

const CLOSED = ["Sold", "Rented", "Archived"];

/** The caller's own plan and packages (GET /api/account/payments). */
export async function accountPayments(uid: string, now = new Date()): Promise<AccountPayments> {
  const db = adminDb();
  const [scope, pkgSnap, planDoc, planRecord] = await Promise.all([
    planScopeFor(uid),
    db.collection(PACKAGES).where("ownerId", "==", uid).get(),
    db.collection(AGENT_PLANS).doc(uid).get(),
    readPlanCover(uid),
  ]);
  const plan =
    scope.kind === "plan"
      ? {
          planName: scope.name,
          limit: scope.limit,
          live: await liveCountFor(uid, scope),
          agency: scope.scope === "agency" && scope.principalUid !== uid,
          bill: planRecord ? panelFor("plan", uid, planRecord, planDoc.get("proofs"), now) : null,
        }
      : null;
  const records = pkgSnap.docs.filter((d) => isBillStatus(d.get("status")));
  const listings = records.length ? await db.getAll(...records.map((d) => db.doc(`properties/${d.id}`))) : [];
  const byId = new Map(listings.map((l) => [l.id, l]));
  const packages = records
    .map((d) => {
      const listing = byId.get(d.id);
      return {
        ...panelFor("package", d.id, asCoverRecord(d.data()), d.get("proofs"), now),
        listingId: d.id,
        title: String(listing?.get("title") ?? "") || "Untitled listing",
        listingStatus: String(listing?.get("status") ?? ""),
        waitingFor: asWaitingFor(listing?.get("waitingFor")) ?? null,
        pausedBy: asPausedBy(listing?.get("pausedBy")) ?? null,
        archivedReason: asArchivedReason(listing?.get("archivedReason")) ?? null,
      };
    })
    .sort((a, b) => Number(CLOSED.includes(a.listingStatus)) - Number(CLOSED.includes(b.listingStatus)) || Number(b.canUpload) - Number(a.canUpload));
  return { needsPackage: scope.kind === "private" || scope.kind === "unverified", plan, packages };
}

export type ListingCover = { covered: boolean; waitingFor: "payment" | "room" | null; scope: PlanScope };

/**
 * Whether this listing may be live now. Developers, admins and moderators are
 * never billed. A listing with a package uses it (an agent who listed
 * privately before verification keeps the package until it ends). Otherwise a
 * plan covers it while there is room, and anyone else needs a package.
 */
export async function listingCover(listing: { id: string; ownerId: string }, now = new Date()): Promise<ListingCover> {
  const scope = await planScopeFor(listing.ownerId);
  if (scope.kind === "unlimited") return { covered: true, waitingFor: null, scope };
  const pkg = await readPackage(listing.id);
  if (pkg) {
    const covered = coverState(pkg, now).covered;
    return { covered, waitingFor: covered ? null : "payment", scope };
  }
  if (scope.kind === "plan") {
    if (scope.limit === null || (await liveCountFor(listing.ownerId, scope, listing.id)) < scope.limit) {
      return { covered: true, waitingFor: null, scope };
    }
    return { covered: false, waitingFor: "room", scope };
  }
  return { covered: false, waitingFor: "payment", scope };
}

/**
 * The lister chooses a package for a listing that has none: one approved
 * before it was sent with a package (in review when payments began, or put
 * back for review after a long pause). Only listers who pay per listing (a
 * private seller, or an agent awaiting verification) choose one.
 */
export async function chooseOwnPackage(listingId: unknown, packageId: unknown, caller: Caller): Promise<void> {
  if (typeof listingId !== "string" || !LISTING_ID_PATTERN.test(listingId)) throw new PaymentError("Choose a listing.");
  if (typeof packageId !== "string" || !packageId) throw new PaymentError("Choose one of the packages.");
  const listing = await adminDb().doc(`properties/${listingId}`).get();
  if (!listing.exists || listing.get("ownerId") !== caller.uid) throw new PaymentError("That listing isn't one of yours, or it no longer exists.", 404);
  if (CLOSED.includes(String(listing.get("status") ?? ""))) throw new PaymentError("This listing is closed, so it needs no package.", 409);
  const scope = await planScopeFor(caller.uid);
  if (scope.kind !== "private" && scope.kind !== "unverified") throw new PaymentError("Your plan covers your listings, so there's no package to choose.", 409);
  await choosePackage(listingId, packageId, caller);
}

/**
 * The lister's package for a listing (the wizard's last step). A new choice
 * replaces one that isn't paid for yet; an invoice for the old package no
 * longer matches, so the bill goes back to "not paid".
 */
export async function choosePackage(listingId: string, packageId: string, caller: Caller): Promise<void> {
  const chosen = listingPackages.find((p) => p.id === packageId);
  if (!chosen) throw new PaymentError("Choose one of the packages.");
  const db = adminDb();
  const listingRef = db.doc(`properties/${listingId}`);
  const pkgRef = db.doc(`${PACKAGES}/${listingId}`);
  await db.runTransaction(async (tx) => {
    const [listing, existing] = await Promise.all([tx.get(listingRef), tx.get(pkgRef)]);
    if (!listing.exists) throw new PaymentError("That listing no longer exists.", 404);
    const audience = listing.get("listingType") === "rent" ? "rent" : "sale";
    if (chosen.audience !== audience) {
      throw new PaymentError(audience === "rent" ? "That package is for selling. Choose a rental package." : "That package is for renting. Choose a sale package.");
    }
    const item = packageBill(chosen);
    if (!existing.exists) {
      tx.create(pkgRef, {
        ownerId: listing.get("ownerId"),
        listingId,
        status: "not_paid",
        item,
        startsAt: null,
        endsAt: null,
        graceDays: GRACE_DAYS,
        clearingUntil: null,
        history: [],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return;
    }
    const record = asCoverRecord(existing.data() ?? {});
    if (record.item?.kind === "package" && record.item.packageId === chosen.id) return;
    if (record.item && (record.status === "paid" || record.status === "free")) {
      throw new PaymentError("This listing's package is already paid for, so it can't change.", 409);
    }
    if (record.item && record.status === "proof_uploaded") {
      throw new PaymentError("You've sent proof of payment for this package, so it can't change. Ask us if it should.", 409);
    }
    tx.update(pkgRef, {
      item,
      status: "not_paid",
      clearingUntil: null,
      history: [
        ...record.history,
        { at: new Date().toISOString(), by: caller.email ?? caller.uid, from: record.status, to: "not_paid", note: `Package changed to ${chosen.name} by the lister` },
      ],
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

function millis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") return Date.parse(value) || 0;
  return 0;
}

/**
 * Sets or ends an agent's plan (console Users, /api/admin/agent-plans), then
 * puts live what the plan now covers: a bigger plan or more months frees room.
 */
export async function setPlanAndPublish(
  uid: string,
  planId: string | null,
  liveListings: number | null,
  months: number,
  by: Caller,
): ReturnType<typeof setAgentPlan> {
  const plan = await setAgentPlan(uid, planId, liveListings, months, by);
  await publishCoveredAfter(uid, by);
  return plan;
}

/**
 * publishCovered after a move that frees room (a pause, a withdrawal, a sale):
 * a failure is logged and never undoes the move. The next run catches up.
 */
export async function publishCoveredAfter(ownerUid: string, by: Caller): Promise<void> {
  if (!ownerUid) return;
  try {
    await publishCovered(ownerUid, by);
  } catch (error) {
    console.error("[payments] publishCovered failed for", ownerUid, error);
  }
}

/**
 * Puts live every waiting listing this owner's cover now covers: approved
 * listings, oldest approval first, and listings paused for payment (back to
 * where they were). Never an owner's or a moderator's pause. Each one is
 * re-read in its own transaction; one still not covered is marked with what
 * it waits for. Returns how many went live.
 */
export async function publishCovered(ownerUid: string, by: Caller, now = new Date()): Promise<number> {
  const db = adminDb();
  const scope = await planScopeFor(ownerUid);
  // A principal's plan also covers their agency's members: their listings waiting for room are checked too.
  const [counted, members] = await Promise.all([countedOwners(ownerUid, scope), db.collection("agency_members").where("principalUid", "==", ownerUid).get()]);
  const owners = [...new Set([...counted, ...members.docs.map((d) => String(d.get("memberUid") ?? "")).filter(Boolean)])];
  const snaps = await Promise.all(owners.map((o) => db.collection("properties").where("ownerId", "==", o).get()));
  const waiting = snaps
    .flatMap((s) => s.docs)
    .filter((d) => d.get("status") === "Approved" || (d.get("status") === "Paused" && d.get("pausedBy") === "payment"))
    .sort((a, b) => millis(a.get("moderatedAt")) - millis(b.get("moderatedAt")));

  let published = 0;
  for (const doc of waiting) {
    const ownerId = String(doc.get("ownerId"));
    const found = await listingCover({ id: doc.id, ownerId }, now);
    const wentLive = await db.runTransaction(async (tx) => {
      const pkgRef = db.doc(`${PACKAGES}/${doc.id}`);
      const [snap, pkgSnap] = await Promise.all([tx.get(doc.ref), tx.get(pkgRef)]);
      const status = String(snap.get("status") ?? "");
      const paymentPause = status === "Paused" && snap.get("pausedBy") === "payment";
      if (status !== "Approved" && !paymentPause) return false;
      // A package's cover is decided from the package as read here, not before.
      const cover = settleCover(found, { unlimited: found.scope.kind === "unlimited", pkg: pkgSnap.exists ? (pkgSnap.data() ?? {}) : null }, now);
      if (!cover.covered) {
        if (snap.get("waitingFor") !== cover.waitingFor) tx.update(doc.ref, { waitingFor: cover.waitingFor });
        return false;
      }
      const from = snap.get("pausedFrom");
      const target = paymentPause && (from === "Published" || from === "Under offer") ? from : "Published";
      tx.update(doc.ref, {
        status: target,
        waitingFor: FieldValue.delete(),
        pausedBy: FieldValue.delete(),
        pausedAt: FieldValue.delete(),
        pausedFrom: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
        ...(snap.get("publishedAt") ? {} : { publishedAt: FieldValue.serverTimestamp() }),
      });
      if (pkgSnap.exists) {
        const record = asCoverRecord(pkgSnap.data() ?? {});
        const started = startCover(record, now.toISOString());
        if (started !== record) tx.update(pkgRef, { startsAt: started.startsAt, endsAt: started.endsAt, updatedAt: FieldValue.serverTimestamp() });
      }
      tx.create(db.collection("audit_logs").doc(), {
        actorId: by.uid,
        actorEmail: by.email ?? "unknown",
        action: "listing.publishCovered",
        resource: `properties/${doc.id}`,
        details: `Went live once covered: ${paymentPause ? "paused for payment" : "approved"} → ${target}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return true;
    });
    if (wentLive) published += 1;
  }
  return published;
}
