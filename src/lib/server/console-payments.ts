// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { isLive } from "@/lib/agent-plans";
import { LISTING_ID_PATTERN } from "@/lib/listing-stats";
import { formatDate } from "@/lib/formatters";
import {
  addWorkingDays,
  asCoverRecord,
  CLEARING_WORKING_DAYS,
  coverState,
  coverWords,
  GRACE_DAYS,
  isBillStatus,
  packageBill,
  PLAN_MONTHS,
  setBillStatus,
  setCoverDates,
  type BillItem,
  type BillStatus,
  type CoverChange,
  type CoverPhase,
  type CoverRecord,
} from "@/lib/payments";
import { agentPlans, listingPackages } from "@/lib/pricing";

import { AGENT_PLANS, countedOwners, planScopeFor } from "./agent-plans";
import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import { adminAuth, adminDb } from "./firebase-admin";
import { paymentUpdateEmail } from "./mail-templates";
import { sendMail } from "./mail";
import { PACKAGES, publishCoveredAfter } from "./payments";

/*
  The admin's payment controls (lister console A3, design section 6.10): every
  private listing's package and every billed agent plan, and the actions that
  move them. Each action is one transaction on the record (its history grows
  with it), then an audit entry, a console event, an e-mail to the lister and
  publishCovered, so a listing the change covers goes live at once.
*/

export class PaymentActionError extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

export type PaymentKind = "package" | "plan";

export type PaymentAction =
  | { do: "status"; to: BillStatus; note: string; months?: number; endsAt?: string | null; clearingUntil?: string | null }
  | { do: "dates"; endsAt: string | null; graceDays: number; note: string }
  | { do: "item"; packageId?: string; planId?: string; months?: number; note: string };

export type PaymentProof = { path: string; name: string; contentType: string; size: number; at: string; by: string };

export type PaymentRow = {
  kind: PaymentKind;
  id: string;
  ownerId: string;
  ownerName: string;
  /** Packages: the listing's title. */
  listingTitle: string | null;
  item: BillItem | null;
  /** "Sell 90", "Team plan, 3 months". */
  itemName: string;
  status: BillStatus;
  phase: CoverPhase;
  label: string;
  next: string;
  /** The plan in force (plans). */
  planId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  graceDays: number;
  clearingUntil: string | null;
  pauseAt: string | null;
  proofs: PaymentProof[];
  history: CoverChange[];
  live: number;
  waiting: number;
  /** Needs the admin: a bill not paid, proof to check, clearing, or overdue. */
  open: boolean;
};

const COLLECTION: Record<PaymentKind, string> = { package: PACKAGES, plan: AGENT_PLANS };
// A Firestore id: a listing id or a uid. No "/" or ".", so it stays one document.
const VALID_ID = LISTING_ID_PATTERN;

function validId(id: unknown): string {
  if (typeof id !== "string" || !VALID_ID.test(id)) throw new PaymentActionError("Send the plan or package to change.");
  return id;
}

export function asPaymentKind(value: unknown): PaymentKind | null {
  return value === "package" || value === "plan" ? value : null;
}

/** A stored record as cover; a plan recorded before A3 ("active", no bill) reads as paid with no end. */
function coverOf(data: FirebaseFirestore.DocumentData | undefined): CoverRecord | null {
  if (!data) return null;
  if (isBillStatus(data.status)) return asCoverRecord(data);
  if (data.status === "active" && typeof data.planId === "string") {
    return { status: "paid", item: null, planId: data.planId, startsAt: null, endsAt: null, graceDays: GRACE_DAYS, clearingUntil: null, history: [] };
  }
  return null;
}

function itemName(item: BillItem | null): string {
  if (!item) return "Nothing billed yet";
  if (item.kind === "package") return listingPackages.find((p) => p.id === item.packageId)?.name ?? item.packageId;
  if (item.kind === "extension") return `Extension, ${item.days} days`;
  const plan = agentPlans.find((p) => p.id === item.planId)?.name ?? item.planId;
  return `${plan} plan, ${item.months} ${item.months === 1 ? "month" : "months"}`;
}

function proofsOf(value: unknown): PaymentProof[] {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is PaymentProof => !!p && typeof p === "object" && typeof (p as PaymentProof).path === "string");
}

const OPEN_PHASES: readonly CoverPhase[] = ["proof_uploaded", "clearing", "invoice_sent", "not_paid", "overdue"];

function rank(row: PaymentRow): number {
  const open = OPEN_PHASES.indexOf(row.phase);
  return open === -1 ? OPEN_PHASES.length : open;
}

async function ownerNames(uids: string[]): Promise<Map<string, { name: string; email: string | null }>> {
  const out = new Map<string, { name: string; email: string | null }>();
  for (let i = 0; i < uids.length; i += 100) {
    const { users } = await adminAuth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const u of users) out.set(u.uid, { name: u.displayName ?? "", email: u.email ?? null });
  }
  const practitioners = await adminDb().getAll(...uids.map((uid) => adminDb().doc(`practitioners/${uid}`)));
  for (const p of practitioners) {
    const full = p.get("fullName");
    if (typeof full === "string" && full) out.set(p.id, { name: full, email: out.get(p.id)?.email ?? null });
  }
  return out;
}

/** Every package and billed plan, open bills and clearing first, then ending soonest. */
export async function listPayments(now = new Date()): Promise<{ rows: PaymentRow[]; openCount: number }> {
  const db = adminDb();
  const [packages, plans] = await Promise.all([db.collection(PACKAGES).get(), db.collection(AGENT_PLANS).get()]);
  const records: Array<{ kind: PaymentKind; id: string; ownerId: string; record: CoverRecord; proofs: PaymentProof[] }> = [];
  for (const doc of packages.docs) {
    const record = coverOf(doc.data());
    if (record) records.push({ kind: "package", id: doc.id, ownerId: String(doc.get("ownerId") ?? ""), record, proofs: proofsOf(doc.get("proofs")) });
  }
  for (const doc of plans.docs) {
    const record = coverOf(doc.data());
    if (record) records.push({ kind: "plan", id: doc.id, ownerId: doc.id, record, proofs: proofsOf(doc.get("proofs")) });
  }
  if (records.length === 0) return { rows: [], openCount: 0 };

  const names = await ownerNames([...new Set(records.map((r) => r.ownerId).filter(Boolean))]);
  const listingIds = records.filter((r) => r.kind === "package").map((r) => r.id);
  const listings = listingIds.length ? await db.getAll(...listingIds.map((id) => db.doc(`properties/${id}`))) : [];
  const listingById = new Map(listings.map((l) => [l.id, l.data()]));
  const waits = (status: string, pausedBy: unknown) => status === "Approved" || (status === "Paused" && pausedBy === "payment");

  const rows = await Promise.all(
    records.map(async ({ kind, id, ownerId, record, proofs }): Promise<PaymentRow> => {
      const state = coverState(record, now);
      const words = coverWords(state, formatDate, record.item?.kind);
      let live = 0;
      let waiting = 0;
      let listingTitle: string | null = null;
      if (kind === "package") {
        const listing = listingById.get(id);
        listingTitle = listing ? String(listing.title ?? "") : null;
        const status = String(listing?.status ?? "");
        if (isLive(status)) live = 1;
        else if (waits(status, listing?.pausedBy)) waiting = 1;
      } else {
        const owners = await countedOwners(ownerId, await planScopeFor(ownerId));
        const snaps = await Promise.all(owners.map((o) => db.collection("properties").where("ownerId", "==", o).select("status", "pausedBy").get()));
        for (const d of snaps.flatMap((s) => s.docs)) {
          const status = String(d.get("status") ?? "");
          if (isLive(status)) live += 1;
          else if (waits(status, d.get("pausedBy"))) waiting += 1;
        }
      }
      const row: PaymentRow = {
        kind,
        id,
        ownerId,
        ownerName: names.get(ownerId)?.name || "Unnamed account",
        listingTitle,
        item: record.item,
        itemName: itemName(record.item),
        status: record.status,
        phase: state.phase,
        label: words.label,
        next: words.next,
        planId: record.planId ?? null,
        startsAt: record.startsAt,
        endsAt: record.endsAt,
        graceDays: record.graceDays,
        clearingUntil: record.clearingUntil,
        pauseAt: state.pauseAt,
        proofs,
        history: record.history,
        live,
        waiting,
        open: false,
      };
      row.open = OPEN_PHASES.includes(row.phase);
      return row;
    }),
  );
  rows.sort((a, b) => rank(a) - rank(b) || (Date.parse(a.endsAt ?? "") || Infinity) - (Date.parse(b.endsAt ?? "") || Infinity));
  return { rows, openCount: rows.filter((r) => r.open).length };
}

function isoOrNull(value: unknown, what: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) throw new PaymentActionError(`${what} isn't a date.`);
  return new Date(value).toISOString();
}

/** What a bill is for, from the admin's choice. */
function chosenItem(kind: PaymentKind, action: Extract<PaymentAction, { do: "item" }>, listingType: string): BillItem {
  if (kind === "package") {
    const chosen = listingPackages.find((p) => p.id === action.packageId);
    if (!chosen) throw new PaymentActionError("Choose one of the packages.");
    if (chosen.audience !== (listingType === "rent" ? "rent" : "sale")) throw new PaymentActionError("That package is for the other kind of listing.");
    return packageBill(chosen);
  }
  const plan = agentPlans.find((p) => p.id === action.planId);
  if (!plan || plan.id === "discovery") throw new PaymentActionError("Choose a paid plan.");
  const months = action.months ?? 1;
  if (!(PLAN_MONTHS as readonly number[]).includes(months)) throw new PaymentActionError("Choose 1, 3, 6 or 12 months.");
  return { kind: "plan", planId: plan.id, months, amountZAR: plan.monthlyZAR === null ? null : plan.monthlyZAR * months };
}

// A clearing bill's item is what applies, so it can't change until the proof is settled.
const PROOF_IN_CHECK = "Proof of payment is being checked: mark it paid, or back to not paid, before billing something else.";

const DONE: Record<BillStatus, string> = {
  not_paid: "Back to not paid",
  invoice_sent: "Invoice sent",
  proof_uploaded: "Allowed while the payment clears",
  paid: "Marked paid",
  free: "Made free",
};

/** One admin action on a package (`packages/{listingId}`) or a plan (`agent_plans/{uid}`). Returns a line for the admin. */
export async function actOnPayment(rawKind: unknown, rawId: unknown, action: PaymentAction, caller: ConsoleCaller, now = new Date()): Promise<string> {
  const kind = asPaymentKind(rawKind);
  if (!kind) throw new PaymentActionError("Say whether it is a package or a plan.");
  const id = validId(rawId);
  if (!action || typeof action !== "object" || !["status", "dates", "item"].includes(action.do)) throw new PaymentActionError("Choose what to change.");
  if (typeof action.note !== "string" || !action.note.trim()) {
    throw new PaymentActionError("Add a note: the lister sees what changed, and the note stays in the history.");
  }
  const db = adminDb();
  const ref = db.collection(COLLECTION[kind]).doc(id);
  const listingRef = db.doc(`properties/${id}`);
  const by = caller.email ?? caller.uid;

  const { before, after, ownerId, title } = await db.runTransaction(async (tx) => {
    const [snap, listing] = await Promise.all([tx.get(ref), kind === "package" ? tx.get(listingRef) : Promise.resolve(null)]);
    const record = coverOf(snap.data());
    if (!record) throw new PaymentActionError(kind === "package" ? "That listing has no package." : "That agent has no billed plan.", 404);
    let result: { ok: true; record: CoverRecord } | { ok: false; error: string };
    if (action.do === "status") {
      if (!isBillStatus(action.to)) throw new PaymentActionError("Choose a payment status.");
      const clearingUntil =
        action.to === "proof_uploaded" ? (isoOrNull(action.clearingUntil, "The clearing deadline") ?? addWorkingDays(now.toISOString(), CLEARING_WORKING_DAYS)) : null;
      if (clearingUntil && Date.parse(clearingUntil) <= now.getTime()) throw new PaymentActionError("The clearing deadline has to be in the future.");
      result = setBillStatus(
        record,
        action.to,
        {
          by,
          note: action.note,
          months: typeof action.months === "number" ? action.months : undefined,
          ...(action.to === "free" ? { endsAt: isoOrNull(action.endsAt, "The end date") } : {}),
          clearingUntil,
        },
        now,
      );
    } else if (action.do === "dates") {
      result = setCoverDates(record, { endsAt: isoOrNull(action.endsAt, "The end date"), graceDays: Number(action.graceDays) }, by, action.note, now);
    } else {
      if (record.status === "proof_uploaded") throw new PaymentActionError(PROOF_IN_CHECK, 409);
      const item = chosenItem(kind, action, String(listing?.get("listingType") ?? "sale"));
      // A different item is a new bill: the cover in force stays until it is paid.
      const fresh = record.status === "paid" || record.status === "free";
      const to: BillStatus = fresh ? "not_paid" : record.status;
      result = {
        ok: true,
        record: {
          ...record,
          item,
          status: to,
          history: [...record.history, { at: now.toISOString(), by, from: record.status, to, note: `${action.note.trim()} (now billing ${itemName(item)})` }],
        },
      };
    }
    if (!result.ok) throw new PaymentActionError(result.error);
    const next = result.record;
    tx.set(
      ref,
      {
        status: next.status,
        item: next.item,
        ...(next.planId ? { planId: next.planId } : {}),
        startsAt: next.startsAt,
        endsAt: next.endsAt,
        graceDays: next.graceDays,
        clearingUntil: next.clearingUntil,
        history: next.history,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: by,
      },
      { merge: true },
    );
    return {
      before: record,
      after: next,
      ownerId: kind === "plan" ? id : String(snap.get("ownerId") ?? ""),
      title: kind === "package" ? String(listing?.get("title") ?? "your listing") : null,
    };
  });

  const state = coverState(after, now);
  const words = coverWords(state, formatDate, after.item?.kind);
  const change =
    action.do === "status"
      ? DONE[after.status]
      : action.do === "dates"
        ? `The end date is now ${after.endsAt ? formatDate(after.endsAt) : "open"}, with ${after.graceDays} days' grace`
        : `Now billing ${itemName(after.item)}`;
  const resource = `${COLLECTION[kind]}/${id}`;
  await db.collection("audit_logs").add({
    actorId: caller.uid,
    actorEmail: caller.email ?? "unknown",
    action: `payment.${action.do}`,
    resource,
    details: `${change}. ${before.status} → ${after.status}. Note: ${action.note.trim().slice(0, 500)}`,
    createdAt: FieldValue.serverTimestamp(),
  });
  await recordConsoleEvent(caller, `payments.${action.do}`, `${change} (${kind === "package" ? "package" : "plan"})`, { kind, id });

  // The lister hears what changed. A failed e-mail is logged in mail_log, not thrown.
  let mailed = false;
  const owner = ownerId ? await adminAuth().getUser(ownerId).catch(() => null) : null;
  if (owner?.email) {
    const what = kind === "package" ? `Your package for “${title}”` : `Your ${agentPlans.find((p) => p.id === (after.item?.kind === "plan" ? after.item.planId : after.planId))?.name ?? ""} plan`.replace("  ", " ");
    const mail = paymentUpdateEmail({ name: owner.displayName ?? null, what, change, label: words.label, next: words.next, path: kind === "package" ? "/seller/account" : "/agent/profile" });
    mailed = (await sendMail({ kind: "payment_update", to: { email: owner.email }, ref: resource, ...mail })).status === "sent";
  }

  await publishCoveredAfter(ownerId, { uid: caller.uid, email: caller.email });
  return `${change}. Now: ${words.label}.${mailed ? " The lister was e-mailed." : ""}`;
}

/**
 * "Bill this plan" from a plan request (console Enquiries): the agent's cover
 * record now bills this plan. The plan in force stays until the bill is paid.
 */
export async function billPlan(uid: string, planId: string, months: number, liveListings: number | null, caller: ConsoleCaller, now = new Date()): Promise<string> {
  validId(uid);
  const item = chosenItem("plan", { do: "item", planId, months, note: "-" }, "sale");
  const plan = agentPlans.find((p) => p.id === planId)!;
  if (plan.liveListings === null && liveListings !== null && !(Number.isInteger(liveListings) && liveListings > 0 && liveListings <= 100_000)) {
    throw new PaymentActionError("Enter the number of live listings agreed in the contract.");
  }
  const ref = adminDb().collection(AGENT_PLANS).doc(uid);
  const by = caller.email ?? caller.uid;
  await adminDb().runTransaction(async (tx) => {
    const record = coverOf((await tx.get(ref)).data()) ?? {
      status: "not_paid" as BillStatus,
      item: null,
      startsAt: null,
      endsAt: null,
      graceDays: GRACE_DAYS,
      clearingUntil: null,
      history: [],
    };
    if (record.status === "proof_uploaded") throw new PaymentActionError(PROOF_IN_CHECK, 409);
    const to: BillStatus = record.status === "paid" || record.status === "free" ? "not_paid" : record.status;
    tx.set(
      ref,
      {
        status: to,
        item,
        ...(record.planId ? { planId: record.planId } : {}),
        startsAt: record.startsAt,
        endsAt: record.endsAt,
        graceDays: record.graceDays,
        clearingUntil: null,
        ...(plan.liveListings === null ? { liveListings } : {}),
        history: [...record.history, { at: now.toISOString(), by, from: record.status, to, note: `Billed ${itemName(item)} from a plan request` }],
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: by,
      },
      { merge: true },
    );
  });
  await adminDb().collection("audit_logs").add({
    actorId: caller.uid,
    actorEmail: caller.email ?? "unknown",
    action: "payment.item",
    resource: `${AGENT_PLANS}/${uid}`,
    details: `Billed ${itemName(item)} from a plan request.`,
    createdAt: FieldValue.serverTimestamp(),
  });
  return `Billed: ${itemName(item)}. Mark it paid under Payments once the invoice is paid.`;
}
