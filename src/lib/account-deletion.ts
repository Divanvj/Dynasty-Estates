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

/**
 * "Delete my account" (tracker 2.5): how recently the person must have signed
 * in. Someone at an unlocked computer, or holding a stolen session, should not
 * be able to delete the account; signing in again proves it is them.
 */
export const SELF_DELETE_SIGN_IN_WINDOW_S = 5 * 60;

/** True when the sign-in (`auth_time` in the ID token, in seconds) is too old to delete the account. */
export function signInTooOld(authTimeSeconds: unknown, nowMs: number): boolean {
  if (typeof authTimeSeconds !== "number" || !Number.isFinite(authTimeSeconds)) return true;
  return nowMs / 1000 - authTimeSeconds > SELF_DELETE_SIGN_IN_WINDOW_S;
}

/** Why a person may not delete their own account themselves, or null when they may. */
export function selfDeletionRefusal(account: { role: string | null; developer: boolean; agencyMembers: number }): string | null {
  if (account.developer || account.role === "developer" || account.role === "admin" || account.role === "moderator") {
    // A developer could otherwise lock the team out of the console by mistake.
    return "This is a staff account. Ask a developer to delete it from the console.";
  }
  if (account.agencyMembers > 0) {
    const n = account.agencyMembers;
    return `Your agency still has ${n} member${n === 1 ? "" : "s"}. Remove ${n === 1 ? "them" : "them all"} under Agency > Team first, so their listings and enquiries are not left without an agency.`;
  }
  return null;
}

/** The typed confirmation must be the account's e-mail address (or, without one, its id), case aside. */
export function confirmationMatches(typed: unknown, account: { email: string | null; uid: string }): boolean {
  if (typeof typed !== "string") return false;
  const want = (account.email ?? account.uid).trim().toLowerCase();
  return typed.trim().toLowerCase() === want;
}
