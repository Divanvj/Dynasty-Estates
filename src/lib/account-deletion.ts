/**
 * Deleting an account (tracker 2.5, decision 15, owner 7 Dec 2026): withdraw
 * the person's live listings, delete their personal details, and keep only
 * what the law requires, for the period the POPIA reviewer sets. Pure, tested
 * in CI (tests/console-part4.test.mjs); the server does the work
 * (src/lib/server/account-deletion.ts).
 *
 * Kept, without personal details: listings (withdrawn), and the enquiries,
 * applications and support requests the person sent (stage, listing and dates
 * only), because they are part of other people's records. A practitioner's
 * name, certificate number and verification decision are kept as the
 * compliance record (to be confirmed with the POPIA reviewer); their contact
 * details are not.
 */

/** Personal fields removed from records that are kept. */
export const STRIP_FIELDS = {
  inquiries: ["userEmail", "contactName", "contactPhone", "notes"],
  applications: ["fullName", "idNumber", "email", "phone", "employer", "netIncome", "applicantEmail"],
  support_requests: ["userEmail", "message"],
  practitioners: ["email", "phone"],
} as const satisfies Record<string, readonly string[]>;

/** Listing statuses left as they are: already out of view, or the record of a sale. */
const KEEP_STATUS = ["Archived", "Sold", "Rented"];

/** The status a listing gets when its owner's account is deleted, or null to leave it. */
export function withdrawnStatus(status: string): "Archived" | null {
  return KEEP_STATUS.includes(status) ? null : "Archived";
}

/** Why this account may not be deleted from the console, or null when it may. */
export function deletionRefusal(target: { uid: string; role: string | null; developer: boolean }, callerUid: string): string | null {
  if (target.uid === callerUid) return "You can't delete your own account here.";
  if (target.developer || target.role === "developer" || target.role === "admin" || target.role === "moderator") {
    return "This is a staff account. Change its role to buyer first, then delete it.";
  }
  return null;
}

/** The typed confirmation must be the account's e-mail address (or, without one, its id), case aside. */
export function confirmationMatches(typed: unknown, account: { email: string | null; uid: string }): boolean {
  if (typeof typed !== "string") return false;
  const want = (account.email ?? account.uid).trim().toLowerCase();
  return typed.trim().toLowerCase() === want;
}
