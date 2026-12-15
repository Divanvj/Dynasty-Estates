import type { PlanRecord } from "./agent-plans";

/**
 * Payment cover (lister console A3, design section 6.10). Pure, tested in CI
 * (tests/payments.test.mjs); no imports apart from types, so Node can run it.
 *
 * Every agent plan (`agent_plans/{uid}`) and private listing package
 * (`packages/{listingId}`) is a cover record: the status of its latest bill,
 * what that bill is for, and the dates of the cover already in force. A
 * listing goes live only while its cover covers it (src/lib/server/payments.ts).
 *
 * - A bill moves through not paid, invoice sent and proof uploaded to paid,
 *   or an admin makes it free. An admin may move it in any direction, with a
 *   note; the dates of cover already in force stay until the admin changes
 *   them (setCoverDates).
 * - "Allow while clearing": proof of payment is in, and the listings may be
 *   live until a deadline (3 working days by default).
 * - A package's days start on its first day live, so review time isn't
 *   counted. A moderator's pause stops the clock; the owner's own doesn't.
 * - Ending soon starts 7 days before the end; overdue at the end; after the
 *   grace period (7 days by default) the cover has ended and its listings pause.
 */

export const BILL_STATUSES = ["not_paid", "invoice_sent", "proof_uploaded", "paid", "free"] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

export const GRACE_DAYS = 7;
export const ENDING_SOON_DAYS = 7;
export const CLEARING_WORKING_DAYS = 3;
export const PLAN_MONTHS = [1, 3, 6, 12] as const;

/** Proof of payment files: the types storage.rules accepts, by content type, and the size limit. */
export const PROOF_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const PROOF_MAX_BYTES = 10 * 1024 * 1024;
/** A proof's path: the owner's own folder and a random file name. */
export const PROOF_PATH = /^payments\/([A-Za-z0-9_-]{1,128})\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/;

const DAY = 86_400_000;
/** South Africa keeps UTC+2 all year. */
const SAST = 2 * 3_600_000;

export type BillItem =
  | { kind: "package"; packageId: string; days: number; amountZAR: number }
  | { kind: "extension"; days: number; amountZAR: number }
  | { kind: "plan"; planId: string; months: number; amountZAR: number | null };

export type CoverChange = { at: string; by: string; from: BillStatus; to: BillStatus; note: string };

export type CoverRecord = {
  /** The latest bill's status. */
  status: BillStatus;
  /** What that bill is for; null for the grace given to listings live before payments. */
  item: BillItem | null;
  /** An agent plan's plan in force. */
  planId?: string;
  /** A package's first day live; a plan's first paid day. */
  startsAt: string | null;
  /** The end of the cover in force; null while a paid package waits to go live, or for cover without an end. */
  endsAt: string | null;
  graceDays: number;
  /** "Allow while clearing": live until this time while proof of payment clears. */
  clearingUntil: string | null;
  /**
   * The plan in force has no end date (recorded before payments, or free with
   * no end) and stays in force while a new bill is open, until it is paid or
   * the admin gives it an end date.
   */
  openEnded?: boolean;
  history: CoverChange[];
};

export type CoverPhase =
  | "not_paid"
  | "invoice_sent"
  | "proof_uploaded"
  | "clearing"
  | "paid"
  | "free"
  | "ending_soon"
  | "overdue"
  | "ended";

export type CoverState = { phase: CoverPhase; covered: boolean; endsAt: string | null; pauseAt: string | null };

export function isBillStatus(value: unknown): value is BillStatus {
  return typeof value === "string" && (BILL_STATUSES as readonly string[]).includes(value);
}

function ms(iso: string | null | undefined): number | null {
  if (typeof iso !== "string") return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

const iso = (t: number) => new Date(t).toISOString();

/** `n` working days on, skipping Saturdays and Sundays in South African time. Public holidays aren't skipped. */
export function addWorkingDays(from: string, n: number): string {
  let t = ms(from) ?? 0;
  let left = n;
  while (left > 0) {
    t += DAY;
    const weekday = new Date(t + SAST).getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return iso(t);
}

/** `n` calendar months on in South African time; the 31st becomes the month's last day. */
export function addMonths(from: string, n: number): string {
  const local = new Date((ms(from) ?? 0) + SAST);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const t = Date.UTC(y, m, Math.min(local.getUTCDate(), last), local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds(), local.getUTCMilliseconds());
  return iso(t - SAST);
}

export function coverState(r: CoverRecord, now: Date): CoverState {
  const t = now.getTime();
  const clearing = ms(r.clearingUntil);
  if (r.status === "proof_uploaded" && clearing !== null && t <= clearing) {
    return { phase: "clearing", covered: true, endsAt: r.endsAt, pauseAt: r.clearingUntil };
  }
  const end = ms(r.endsAt);
  if (end !== null) {
    const graceEnd = end + Math.max(0, r.graceDays) * DAY;
    if (t >= graceEnd) return { phase: "ended", covered: false, endsAt: r.endsAt, pauseAt: iso(graceEnd) };
    if (t >= end) return { phase: "overdue", covered: true, endsAt: r.endsAt, pauseAt: iso(graceEnd) };
    if (end - t <= ENDING_SOON_DAYS * DAY) return { phase: "ending_soon", covered: true, endsAt: r.endsAt, pauseAt: null };
    return { phase: r.status, covered: true, endsAt: r.endsAt, pauseAt: null };
  }
  return { phase: r.status, covered: r.status === "paid" || r.status === "free" || r.openEnded === true, endsAt: null, pauseAt: null };
}

/**
 * A plan in force with no end date. Only plans: a package with no end date
 * is one paid for but not live yet, whose days start on its first day live.
 */
function openPlanInForce(r: CoverRecord): boolean {
  return r.planId !== undefined && r.endsAt === null && (r.status === "paid" || r.status === "free" || r.openEnded === true);
}

/** Marks or clears open-ended cover on `next`, from what was in force in `r`. */
function withOpenEnded(next: CoverRecord, keep: boolean): CoverRecord {
  const { openEnded: _dropped, ...rest } = next;
  void _dropped;
  return keep ? { ...rest, openEnded: true } : rest;
}

/** A different item is a new bill: the cover in force stays until it is paid. */
export function billNewItem(r: CoverRecord, item: BillItem, by: string, note: string, now: Date): CoverRecord {
  const to: BillStatus = r.status === "paid" || r.status === "free" ? "not_paid" : r.status;
  const next: CoverRecord = { ...r, item, status: to, history: [...r.history, { at: iso(now.getTime()), by, from: r.status, to, note: note.trim() }] };
  return withOpenEnded(next, openPlanInForce(r));
}

/**
 * Cover as the package read inside a transaction says (`before` is what was
 * found just before it: a plan's room, or no package). Never billed: as found.
 */
export function settleCover(
  before: { covered: boolean; waitingFor: "payment" | "room" | null },
  opts: { unlimited: boolean; pkg: Record<string, unknown> | null },
  now: Date,
): { covered: boolean; waitingFor: "payment" | "room" | null } {
  if (opts.unlimited || !opts.pkg) return before;
  const covered = coverState(asCoverRecord(opts.pkg), now).covered;
  return { covered, waitingFor: covered ? null : "payment" };
}

/** The name a proof is saved under on the admin's computer: the lister's name, cleaned, with its real type's extension. */
export function proofFileName(name: string, contentType: string): string {
  const ext = PROOF_TYPES[contentType] ?? "bin";
  const base = name
    .replace(/\.[^.]*$/, "")
    .replace(/[^\p{L}\p{N} _()-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim();
  return `${base || "proof-of-payment"}.${ext}`;
}

/** The lister's words for a phase. `itemKind` is what the bill is for. */
export function coverWords(
  state: CoverState,
  formatDate: (iso: string) => string,
  itemKind?: BillItem["kind"] | null,
): { label: string; next: string } {
  const on = (value: string | null) => (value ? formatDate(value) : "");
  switch (state.phase) {
    case "not_paid":
      return { label: "Not paid yet", next: "We'll e-mail you an invoice." };
    case "invoice_sent":
      return { label: "Invoice sent", next: "Pay it, then upload proof of payment here." };
    case "proof_uploaded":
      return { label: "Proof of payment received", next: "We'll confirm once the payment clears." };
    case "clearing":
      return { label: "Live while your payment clears", next: `Until ${on(state.pauseAt)}. We'll confirm once it clears.` };
    case "paid":
      return {
        label: "Paid",
        next: state.endsAt ? `Ends ${on(state.endsAt)}.` : itemKind === "package" ? "Its days start when it goes live." : "",
      };
    case "free":
      return { label: "Free", next: state.endsAt ? `Until ${on(state.endsAt)}.` : "" };
    case "ending_soon":
      return { label: `Ends ${on(state.endsAt)}`, next: "Extend it to stay live." };
    case "overdue":
      return { label: "Overdue", next: `Pay by ${on(state.pauseAt)}, or its listings pause.` };
    case "ended":
      return { label: "Ended", next: "Its listings are paused until it's paid." };
  }
}

type Result = { ok: true; record: CoverRecord } | { ok: false; error: string };

const NOTE_NEEDED = "Add a note: the lister sees what changed, and the note stays in the history.";

export function setBillStatus(
  r: CoverRecord,
  to: BillStatus,
  opts: { by: string; note: string; months?: number; endsAt?: string | null; clearingUntil?: string | null },
  now: Date,
): Result {
  if (!isBillStatus(to)) return { ok: false, error: "Unknown status." };
  const note = opts.note.trim();
  if (!note) return { ok: false, error: NOTE_NEEDED };
  const t = now.getTime();
  const nowIso = iso(t);
  // Moving to an unpaid status keeps a plan in force that has no end date.
  const next: CoverRecord = withOpenEnded(
    { ...r, status: to, clearingUntil: null, history: [...r.history, { at: nowIso, by: opts.by, from: r.status, to, note }] },
    to !== "paid" && to !== "free" && openPlanInForce(r),
  );

  if (to === "paid") {
    const item = r.item;
    if (!item) return { ok: false, error: "Choose what was paid for first." };
    if (item.kind === "plan") {
      const months = opts.months ?? item.months;
      if (!(PLAN_MONTHS as readonly number[]).includes(months)) return { ok: false, error: "Choose 1, 3, 6 or 12 months." };
      const end = ms(r.endsAt);
      const from = end !== null && end > t && r.planId === item.planId ? (r.endsAt as string) : nowIso;
      // Another period than the one billed: that period's amount.
      next.item = { ...item, months, amountZAR: item.amountZAR === null ? null : Math.round((item.amountZAR / item.months) * months) };
      next.planId = item.planId;
      next.startsAt = r.startsAt ?? nowIso;
      next.endsAt = addMonths(from, months);
    } else if (item.kind === "package") {
      const start = ms(r.startsAt);
      next.endsAt = r.endsAt ?? (start !== null ? iso(start + item.days * DAY) : null);
    } else {
      const end = ms(r.endsAt);
      const stillCovered = end !== null && t < end + Math.max(0, r.graceDays) * DAY;
      next.endsAt = iso((stillCovered ? (end as number) : t) + item.days * DAY);
    }
  } else if (to === "free") {
    next.startsAt = r.startsAt ?? nowIso;
    next.endsAt = opts.endsAt !== undefined ? opts.endsAt : r.endsAt;
  } else if (to === "proof_uploaded") {
    next.clearingUntil = opts.clearingUntil ?? null;
  }
  return { ok: true, record: next };
}

/** The admin's direct control over the dates: end the cover, move its end, change the grace period. */
export function setCoverDates(
  r: CoverRecord,
  dates: { endsAt: string | null; graceDays: number },
  by: string,
  note: string,
  now: Date,
): Result {
  if (!note.trim()) return { ok: false, error: NOTE_NEEDED };
  if (!Number.isInteger(dates.graceDays) || dates.graceDays < 0 || dates.graceDays > 60) {
    return { ok: false, error: "The grace period is 0 to 60 days." };
  }
  if (dates.endsAt !== null && ms(dates.endsAt) === null) return { ok: false, error: "That end date isn't a date." };
  return {
    ok: true,
    // An end date replaces open-ended cover.
    record: withOpenEnded(
      {
        ...r,
        endsAt: dates.endsAt,
        graceDays: dates.graceDays,
        history: [...r.history, { at: iso(now.getTime()), by, from: r.status, to: r.status, note: note.trim() }],
      },
      dates.endsAt === null && r.openEnded === true,
    ),
  };
}

/** The first day live: a package's days start now. */
export function startCover(r: CoverRecord, liveAt: string): CoverRecord {
  if (r.startsAt) return r;
  const t = ms(liveAt);
  if (t === null) return r;
  const clearing = r.status === "proof_uploaded" && (ms(r.clearingUntil) ?? -Infinity) >= t;
  if (r.status !== "paid" && r.status !== "free" && !clearing) return r;
  const endsAt = r.status === "paid" && r.item?.kind === "package" && !r.endsAt ? iso(t + r.item.days * DAY) : r.endsAt;
  return { ...r, startsAt: iso(t), endsAt };
}

/** A moderator's pause: the end moves later by the time it was paused. */
export function stopClock(r: CoverRecord, from: string, to: string): CoverRecord {
  const end = ms(r.endsAt);
  const a = ms(from);
  const b = ms(to);
  if (end === null || a === null || b === null || b <= a) return r;
  return { ...r, endsAt: iso(end + (b - a)) };
}

export function packageBill(pkg: { id: string; durationDays: number; priceZAR: number }): BillItem {
  return { kind: "package", packageId: pkg.id, days: pkg.durationDays, amountZAR: pkg.priceZAR };
}

function asItem(value: unknown): BillItem | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  if (v.kind === "package" && typeof v.packageId === "string" && num(v.days) !== null && num(v.amountZAR) !== null) {
    return { kind: "package", packageId: v.packageId, days: num(v.days)!, amountZAR: num(v.amountZAR)! };
  }
  if (v.kind === "extension" && num(v.days) !== null && num(v.amountZAR) !== null) {
    return { kind: "extension", days: num(v.days)!, amountZAR: num(v.amountZAR)! };
  }
  if (v.kind === "plan" && typeof v.planId === "string" && num(v.months) !== null) {
    return { kind: "plan", planId: v.planId, months: num(v.months)!, amountZAR: num(v.amountZAR) };
  }
  return null;
}

const isoOrNull = (value: unknown) => (typeof value === "string" && ms(value) !== null ? value : null);

/** A stored cover record, read leniently: dates as ISO strings, unknown fields dropped. */
export function asCoverRecord(doc: Record<string, unknown>): CoverRecord {
  const history = Array.isArray(doc.history)
    ? (doc.history as unknown[]).filter(
        (h): h is CoverChange =>
          !!h && typeof h === "object" && isBillStatus((h as CoverChange).from) && isBillStatus((h as CoverChange).to),
      )
    : [];
  return {
    status: isBillStatus(doc.status) ? doc.status : "not_paid",
    item: asItem(doc.item),
    ...(typeof doc.planId === "string" ? { planId: doc.planId } : {}),
    startsAt: isoOrNull(doc.startsAt),
    endsAt: isoOrNull(doc.endsAt),
    graceDays: typeof doc.graceDays === "number" && doc.graceDays >= 0 ? Math.floor(doc.graceDays) : GRACE_DAYS,
    clearingUntil: isoOrNull(doc.clearingUntil),
    ...(doc.openEnded === true ? { openEnded: true } : {}),
    history,
  };
}

/** A stored plan or package as cover; a plan recorded before A3 ("active", no bill) reads as paid with no end. */
export function coverFromStored(doc: Record<string, unknown> | undefined): CoverRecord | null {
  if (!doc) return null;
  if (isBillStatus(doc.status)) return asCoverRecord(doc);
  if (doc.status === "active" && typeof doc.planId === "string") {
    return { status: "paid", item: null, planId: doc.planId, startsAt: null, endsAt: null, graceDays: GRACE_DAYS, clearingUntil: null, history: [] };
  }
  return null;
}

/**
 * An agent's stored plan as the plan rules (lib/agent-plans.ts resolvePlan)
 * read it: active while its cover covers it. A record from before A3
 * ("active" or "ended", no bill) reads as it is. Null means Discovery.
 */
export function planRecordFromCover(doc: Record<string, unknown>, now: Date): PlanRecord | null {
  const liveListings = typeof doc.liveListings === "number" ? doc.liveListings : null;
  if (doc.status === "active" || doc.status === "ended") {
    return typeof doc.planId === "string" ? { planId: doc.planId, status: doc.status, liveListings } : null;
  }
  if (!isBillStatus(doc.status)) return null;
  const record = asCoverRecord(doc);
  const state = coverState(record, now);
  const planId = state.phase === "clearing" && record.item?.kind === "plan" ? record.item.planId : record.planId;
  if (!planId) return null;
  return { planId, status: state.covered ? "active" : "ended", liveListings };
}
