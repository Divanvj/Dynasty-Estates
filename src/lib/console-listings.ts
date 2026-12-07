/**
 * Console part 4c, Listings: which actions a listing's status allows and where
 * each one leads. Pure, tested in CI (tests/console-part4.test.mjs); the
 * server (src/lib/server/console-listings.ts) and the page share it.
 *
 * Going live is always a review decision (approve, with the plan check of
 * tracker 2.15). Sold, let and under offer go through the owner's own sale
 * routes, so the console does not set them.
 */

export type ListingAction = "approve" | "needsChanges" | "reject" | "pause" | "archive" | "restoreDraft";

export const ACTION_LABEL: Record<ListingAction, string> = {
  approve: "Approve and publish",
  needsChanges: "Needs changes",
  reject: "Reject",
  pause: "Take out of search",
  archive: "Archive",
  restoreDraft: "Restore as a draft",
};

/** Actions that need a note for the owner (they see it in their portal). */
export const NOTE_REQUIRED: ReadonlySet<ListingAction> = new Set(["needsChanges", "reject", "pause"]);

/** The status each non-review action leads to. Review decisions go through the moderation decision. */
export const ACTION_STATUS: Record<"pause" | "archive" | "restoreDraft", string> = {
  pause: "Paused",
  archive: "Archived",
  restoreDraft: "Draft",
};

export function allowedActions(status: string): ListingAction[] {
  switch (status) {
    case "Submitted":
      return ["approve", "needsChanges", "reject"];
    case "Published":
    case "Under offer":
      return ["pause", "archive"];
    case "Paused":
    case "Needs changes":
    case "Draft":
    case "Approved":
      return ["archive"];
    case "Archived":
      return ["restoreDraft"];
    default:
      // Sold and Rented are the record of a sale.
      return [];
  }
}

/** Deleting asks for the listing's title, typed as shown (case and spacing aside). */
export function titleConfirmed(typed: unknown, title: string): boolean {
  if (typeof typed !== "string") return false;
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  return norm(typed) === norm(title) && norm(title).length > 0;
}
