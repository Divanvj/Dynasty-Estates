/**
 * Where a listing stands, in plain words, for its owner (tracker 2.22, "review
 * status in plain words"). Shown at the top of the listing's page in both
 * portals. The moderator's note (`moderationFeedback`) is what a reviewer
 * wrote when asking for changes, rejecting, or taking the listing out of
 * search from the console; it is quoted, never paraphrased.
 *
 * Pure (no Firebase): tested in CI (tests/listing-insights.test.mjs).
 */

export type ReviewTone = "info" | "attention" | "neutral";

export type ReviewWords = {
  tone: ReviewTone;
  title: string;
  detail: string;
  /** The owner's next step: edit and send for review again. */
  edit: boolean;
};

export function reviewWords(status: string, note?: string | null): ReviewWords | null {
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
      return { tone: "info", title: "Approved", detail: "It goes live in a moment.", edit: false };
    case "Paused":
      return {
        tone: "attention",
        title: "Paused: out of search",
        detail: hasNote
          ? "Buyers can't find it right now. The note below says why; edit the listing and save it to send it for review again."
          : "Buyers can't find it right now. Edit and save it to send it for review again.",
        edit: true,
      };
    case "Archived":
      return {
        tone: "neutral",
        title: hasNote ? "Not approved" : "Archived",
        detail: hasNote
          ? "The moderator's note below gives the reason. It stays here for your records and can't be seen by buyers."
          : "Buyers can't see it. It stays here for your records.",
        edit: false,
      };
    default:
      // Published, Under offer, Sold, Rented: the status chip and the sale
      // panel already say it; no review to explain.
      return null;
  }
}
