/**
 * A listing's status in the words a lister sees (lister console design 6.6).
 * The stored `ListingLifecycleStatus` values stay as they are; staff pages
 * keep showing them raw.
 *
 * `Paused` and `Archived` each have more than one cause, so the listing
 * stores why (design 6.7):
 * - `pausedBy`: the lister's own pause, a moderator's "take out of search",
 *   or the payment rules (A3);
 * - `archivedReason`: the lister withdrew it, or a moderator rejected it.
 * An approved listing waits until a plan or package covers it (A3):
 * `waitingFor` says whether for payment or for room on the agent's plan.
 * Listings paused or archived before these fields existed were all staff
 * decisions: no lister screen could set either status.
 *
 * Pure (type imports only): tested by tests/listing-labels.test.mjs.
 */
import type { ListingLifecycleStatus } from "./types/domain";

export type PausedBy = "owner" | "moderator" | "payment";
export type ArchivedReason = "withdrawn" | "rejected";
export type StatusTone = "late" | "soon" | "neutral" | "good";
export type WaitingFor = "payment" | "room";

export function statusView(listing: {
  status: ListingLifecycleStatus | string;
  pausedBy?: PausedBy | null;
  archivedReason?: ArchivedReason | null;
  waitingFor?: WaitingFor | null;
}): { label: string; tone: StatusTone } {
  switch (listing.status) {
    case "Published":
      return { label: "Live", tone: "good" };
    case "Submitted":
      return { label: "Waiting for review", tone: "soon" };
    case "Needs changes":
      return { label: "Sent back", tone: "late" };
    case "Approved":
      return { label: listing.waitingFor === "room" ? "Waiting for room on your plan" : "Waiting for payment", tone: "soon" };
    case "Under offer":
      return { label: "Under offer", tone: "soon" };
    case "Rented":
      return { label: "Let", tone: "neutral" };
    case "Paused":
      if (listing.pausedBy === "owner") return { label: "Paused", tone: "neutral" };
      if (listing.pausedBy === "payment") return { label: "Paused: payment due", tone: "late" };
      return { label: "Taken out of search", tone: "late" };
    case "Archived":
      return listing.archivedReason === "withdrawn" ? { label: "Withdrawn", tone: "neutral" } : { label: "Not approved", tone: "late" };
    default:
      // Draft, Sold, and anything unexpected: the stored words.
      return { label: listing.status || "Draft", tone: "neutral" };
  }
}

/** Reads the stored reason fields, ignoring anything else. */
export function asPausedBy(value: unknown): PausedBy | undefined {
  return value === "owner" || value === "moderator" || value === "payment" ? value : undefined;
}

export function asWaitingFor(value: unknown): WaitingFor | undefined {
  return value === "payment" || value === "room" ? value : undefined;
}

export function asArchivedReason(value: unknown): ArchivedReason | undefined {
  return value === "withdrawn" || value === "rejected" ? value : undefined;
}
