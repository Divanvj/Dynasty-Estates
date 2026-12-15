/**
 * Where a listing stands, in plain words, for its owner (tracker 2.22, "review
 * status in plain words"). Shown at the top of the listing's page in both
 * portals. The moderator's note (`moderationFeedback`) is what a reviewer
 * wrote when asking for changes, rejecting, or taking the listing out of
 * search from the console; it is quoted, never paraphrased.
 *
 * Pure (no Firebase): tested in CI (tests/listing-insights.test.mjs).
 */
import type { ArchivedReason, PausedBy, WaitingFor } from "./listing-labels";

export type ReviewTone = "info" | "attention" | "neutral";

export type ReviewWords = {
  tone: ReviewTone;
  title: string;
  detail: string;
  /** The owner's next step: edit and send for review again. */
  edit: boolean;
  /** Quote the moderator's note. Not after the owner's own pause or withdrawal, when an old note no longer applies. */
  quoteNote: boolean;
};

/**
 * `why` tells the lister's own pause or withdrawal from a moderator's
 * (`pausedBy`, `archivedReason`; see lib/listing-labels.ts).
 */
export function reviewWords(
  status: string,
  note?: string | null,
  why: { pausedBy?: PausedBy | null; archivedReason?: ArchivedReason | null; waitingFor?: WaitingFor | null } = {},
): ReviewWords | null {
  const words = reviewWordsFor(status, note, why);
  return words ? { quoteNote: true, ...words } : null;
}

function reviewWordsFor(
  status: string,
  note: string | null | undefined,
  why: { pausedBy?: PausedBy | null; archivedReason?: ArchivedReason | null; waitingFor?: WaitingFor | null },
): (Omit<ReviewWords, "quoteNote"> & { quoteNote?: boolean }) | null {
  const hasNote = Boolean(note && note.trim());
  switch (status) {
    case "Draft":
      return {
        tone: "neutral",
        title: "Draft: not sent for review",
        detail: "Only you can see it. Finish the details and photos, then send it for review to go live.",
        edit: true,
      };
    case "Submitted":
      return {
        tone: "info",
        title: "Waiting for review",
        detail: "A Dynasty moderator checks every listing before it goes live, and you'll see the outcome here. You can still make changes; saving sends it for review again.",
        edit: false,
      };
    case "Needs changes":
      return {
        tone: "attention",
        title: "Changes needed before it can go live",
        detail: hasNote
          ? "The moderator's note below says what to change. Edit the listing and save it to send it for review again."
          : "Edit the listing and save it to send it for review again.",
        edit: true,
      };
    case "Approved":
      // Lister console A3: approved, it waits until it is paid for or the plan has room.
      if (why.waitingFor === "payment") {
        return { tone: "attention", title: "Approved: waiting for payment", detail: "It goes live once it's paid for. Your package and how to pay are below.", edit: false };
      }
      if (why.waitingFor === "room") {
        return {
          tone: "attention",
          title: "Approved: waiting for room on your plan",
          detail: "It goes live by itself once there's room: pause, withdraw or mark one of your live listings sold or let, or move to a bigger plan.",
          edit: false,
        };
      }
      return { tone: "info", title: "Approved", detail: "It goes live in a moment.", edit: false };
    case "Paused":
      if (why.pausedBy === "owner") {
        return {
          tone: "neutral",
          title: "Paused by you",
          detail: "Buyers can't find it, its figures are kept, and it doesn't count towards your plan. Put it back on the market from the More menu: within 30 days it goes straight back; after that it is checked again first.",
          edit: false,
          quoteNote: false,
        };
      }
      if (why.pausedBy === "payment") {
        return {
          tone: "attention",
          title: "Paused: payment due",
          detail: "Buyers can't find it right now. It goes back on the market by itself once the payment is recorded.",
          edit: false,
          quoteNote: false,
        };
      }
      return {
        tone: "attention",
        title: "Taken out of search by Dynasty",
        detail: hasNote
          ? "Buyers can't find it right now. The note below says why; edit the listing and save it to send it for review again."
          : "Buyers can't find it right now. Edit and save it to send it for review again.",
        edit: true,
      };
    case "Archived":
      if (why.archivedReason === "withdrawn") {
        return {
          tone: "neutral",
          title: "Withdrawn by you",
          detail: "Buyers can't see it. It stays here for your records, and can come back only as a copy.",
          edit: false,
          quoteNote: false,
        };
      }
      return {
        tone: "neutral",
        title: "Not approved",
        detail: hasNote
          ? "The moderator's note below gives the reason. It stays here for your records and can't be seen by buyers."
          : "Dynasty took it off the site. Buyers can't see it; it stays here for your records.",
        edit: false,
      };
    default:
      // Published, Under offer, Sold, Rented: the status chip and the sale
      // panel already say it; no review to explain.
      return null;
  }
}
