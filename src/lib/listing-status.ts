import type { PausedBy } from "./listing-labels";
import type { ListingLifecycleStatus } from "./types/domain";

/**
 * The status moves a lister may make on their own listing (S1-8, lister
 * console design 6.7): under offer and back, pause, put back on the market,
 * and withdraw. Selling or letting is the sale panel's (lib/sales.ts), and
 * publishing is a moderator's.
 *
 * Every move goes through /api/listings/[id]/status, never a browser write:
 * - `Under offer` is a public status, and the owner may not write it;
 * - who paused a listing (`pausedBy`) decides whether it may come back
 *   without review, so the browser must not be able to forge it;
 * - each move files an audit entry.
 *
 * Only the lister's own pause comes back without review, and only within
 * PUT_BACK_DAYS. A moderator's pause stays until a moderator lifts it; a
 * payment pause lifts itself when the payment is recorded (A3). A listing
 * paused before `pausedBy` existed was paused by a moderator: no lister
 * screen could pause.
 *
 * Pure (type imports only): tested by tests/listing-status.test.mjs.
 */

export const PUT_BACK_DAYS = 30;

export const OWNER_MOVES = ["underOffer", "backOnMarket", "pause", "putBack", "withdraw"] as const;
export type OwnerMove = (typeof OWNER_MOVES)[number];

export function isOwnerMove(value: unknown): value is OwnerMove {
  return typeof value === "string" && (OWNER_MOVES as readonly string[]).includes(value);
}

export type OwnerListingState = {
  status: ListingLifecycleStatus | string;
  pausedBy?: PausedBy | null;
  /** ISO time of the pause. */
  pausedAt?: string | null;
  pausedFrom?: "Published" | "Under offer" | null;
};

export type MovePlan =
  | {
      ok: true;
      status: ListingLifecycleStatus;
      /** Fields to write with the new status. */
      set: Record<string, string>;
      /** Fields to delete. */
      clear: string[];
      /** The audit entry's `action`. */
      action: string;
      /** Going live: the agent's plan limit must allow one more live listing. */
      checkPlan: boolean;
    }
  | { ok: false; message: string };

const PAUSE_FIELDS = ["pausedBy", "pausedAt", "pausedFrom"];
const CLOSED = ["Sold", "Rented", "Archived"];
const DAY_MS = 86_400_000;

function refuse(message: string): MovePlan {
  return { ok: false, message };
}

export function planOwnerMove(listing: OwnerListingState, move: OwnerMove, nowIso: string): MovePlan {
  const status = listing.status;
  switch (move) {
    case "underOffer":
      if (status !== "Published") return refuse("Only a live listing can be marked as under offer.");
      return { ok: true, status: "Under offer", set: {}, clear: [], action: "listing.underOffer", checkPlan: false };
    case "backOnMarket":
      if (status !== "Under offer") return refuse("Only a listing under offer can go back on the market this way.");
      return { ok: true, status: "Published", set: {}, clear: [], action: "listing.backOnMarket", checkPlan: false };
    case "pause":
      if (status !== "Published" && status !== "Under offer") return refuse("Only a live listing can be paused.");
      return {
        ok: true,
        status: "Paused",
        set: { pausedBy: "owner", pausedAt: nowIso, pausedFrom: status },
        clear: [],
        action: "listing.pause",
        checkPlan: false,
      };
    case "putBack": {
      if (status !== "Paused") return refuse("Only a paused listing can be put back on the market.");
      if (listing.pausedBy === "payment") return refuse("This listing is paused until its payment is recorded.");
      if (listing.pausedBy !== "owner") {
        return refuse("Dynasty's moderators took this listing out of search. Fix what their note asks and save it; it goes back once approved.");
      }
      const pausedMs = Date.parse(listing.pausedAt ?? "");
      const recent = Number.isFinite(pausedMs) && Date.parse(nowIso) - pausedMs <= PUT_BACK_DAYS * DAY_MS;
      if (!recent) {
        return { ok: true, status: "Submitted", set: {}, clear: PAUSE_FIELDS, action: "listing.putBackForReview", checkPlan: false };
      }
      return {
        ok: true,
        status: listing.pausedFrom === "Under offer" ? "Under offer" : "Published",
        set: {},
        clear: PAUSE_FIELDS,
        action: "listing.putBack",
        checkPlan: true,
      };
    }
    case "withdraw":
      if (CLOSED.includes(status)) return refuse("This listing is already closed.");
      return {
        ok: true,
        status: "Archived",
        set: { archivedReason: "withdrawn", withdrawnAt: nowIso },
        clear: PAUSE_FIELDS,
        action: "listing.withdraw",
        checkPlan: false,
      };
  }
}

/** The moves the menu offers: exactly those the planner accepts now. */
export function ownerMoves(listing: OwnerListingState, nowIso: string): OwnerMove[] {
  return OWNER_MOVES.filter((move) => planOwnerMove(listing, move, nowIso).ok);
}

type MoveCopy = { button: string; title: string; body: string; confirm: string };

/** What each move is called and what it does, in one place for both portals. */
export const MOVE_COPY: Record<OwnerMove, MoveCopy> = {
  underOffer: {
    button: "Mark as under offer",
    title: "Mark this listing as under offer?",
    body: "Buyers see an “Under offer” label on the listing and in search. It stays listed and enquiries still reach you, so you can fall back on them if the offer fails.",
    confirm: "Mark as under offer",
  },
  backOnMarket: {
    button: "Back on the market",
    title: "Put this listing back on the market?",
    body: "The “Under offer” label comes off and the listing reads as openly available again.",
    confirm: "Back on the market",
  },
  pause: {
    button: "Pause",
    title: "Pause this listing?",
    body: `It leaves search at once. Its figures are kept, and it doesn't count towards your plan. Put it back within ${PUT_BACK_DAYS} days and it goes straight back; after that it's checked again first.`,
    confirm: "Pause",
  },
  putBack: {
    button: "Put back on the market",
    title: "Put this listing back on the market?",
    body: `Paused less than ${PUT_BACK_DAYS} days ago, it goes straight back into search. After that, a moderator checks it again first.`,
    confirm: "Put back on the market",
  },
  withdraw: {
    button: "Withdraw",
    title: "Withdraw this listing?",
    body: "It comes off Dynasty and can't be put back. You can copy it as a new listing later.",
    confirm: "Withdraw",
  },
};

/** For a lister who can't copy a listing yet (private sellers until A3). */
export const WITHDRAW_BODY_NO_COPY = "It comes off Dynasty and can't be put back. Pause it instead if you may want it back.";

// --- Until Task 6 of A2 removes their last callers (the old two-state control). ---

export const MARKET_STATUSES = ["Published", "Under offer"] as const satisfies readonly ListingLifecycleStatus[];

export type MarketStatus = (typeof MARKET_STATUSES)[number];

export function isMarketStatus(value: unknown): value is MarketStatus {
  return typeof value === "string" && (MARKET_STATUSES as readonly string[]).includes(value);
}

/**
 * The move a portal may ask for from `current`, or null when the listing is
 * not on the market (a draft, or already sold) and cannot move at all.
 */
export function nextMarketStatus(current: string): MarketStatus | null {
  if (current === "Published") return "Under offer";
  if (current === "Under offer") return "Published";
  return null;
}

/** What each move is called and what it does, in one place for both portals. */
export const MARKET_STATUS_MOVE: Record<MarketStatus, { button: string; title: string; body: string; confirm: string }> = {
  "Under offer": {
    button: "Mark as under offer",
    title: "Mark this listing as under offer?",
    body: "Buyers see an “Under offer” label on the listing and in search. It stays listed and enquiries still reach you, so you can fall back on them if the offer fails.",
    confirm: "Mark as under offer",
  },
  Published: {
    button: "Back on the market",
    title: "Put this listing back on the market?",
    body: "The “Under offer” label comes off and the listing reads as openly available again.",
    confirm: "Back on the market",
  },
};
