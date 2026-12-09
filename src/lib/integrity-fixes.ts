/**
 * One-click fixes for the data integrity scan (console part 4d, design
 * docs/superpowers/specs/2026-12-07-console-management-design.md). Only the
 * findings whose fix is safe have one: each fix changes the one record type
 * it names, says so before it runs, and checks every record again on the
 * server, so a stale scan cannot make it touch something that is now fine.
 *
 * Pure (no Firebase): used by the console page and the route, tested in CI.
 */

/** "1 account", "3 accounts" (as countOf in formatters.ts; kept import-free so CI can run this file directly). */
const countOf = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`;

export const FIXABLE_CHECKS = ["fingerprint-orphans", "auth-no-profile", "role-mismatch"] as const;
export type FixableCheck = (typeof FIXABLE_CHECKS)[number];

/** At most this many records per fix (one request, a few Firestore batches). */
export const MAX_FIX_ITEMS = 500;

export function isFixableCheck(check: unknown): check is FixableCheck {
  return typeof check === "string" && (FIXABLE_CHECKS as readonly string[]).includes(check);
}

export const INTEGRITY_FIX: Record<FixableCheck, { button: string; question: (n: number) => string }> = {
  "fingerprint-orphans": {
    button: "Remove them",
    question: (n) =>
      `Deletes ${countOf(n, "photo fingerprint")} whose listing is gone, so the duplicate-photo check stops matching those photos. Nothing else changes. (The nightly file clean-up removes these too.)`,
  },
  "auth-no-profile": {
    button: "Create the profiles",
    question: (n) =>
      `Creates a profile for ${countOf(n, "account")} from what the sign-in account holds: e-mail, phone, name and role. A profile written in the meantime is left as it is.`,
  },
  "role-mismatch": {
    button: "Match the profiles to the claim",
    question: (n) =>
      `Sets the profile role to the role claim on ${countOf(n, "account")}. The claim is what the security rules enforce, so nobody gains or loses access; only what the site displays changes.`,
  },
};

/**
 * The record ids a fix request may name: a list of non-empty strings without
 * slashes (a Firestore id or an Auth uid), de-duplicated. Null when the list
 * is not one, is empty, or is longer than MAX_FIX_ITEMS.
 */
export function fixIds(ids: unknown): string[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_FIX_ITEMS) return null;
  const clean = new Set<string>();
  for (const id of ids) {
    if (typeof id !== "string" || !id || id.length > 200 || id.includes("/")) return null;
    clean.add(id);
  }
  return [...clean];
}

/** What a fix did, in one line for the page and the event log. */
export function fixSummary(outcome: { fixed: number; skipped: number }): string {
  const done = outcome.fixed === 1 ? "1 record fixed" : `${outcome.fixed} records fixed`;
  if (!outcome.skipped) return done;
  return `${done}; ${outcome.skipped} left alone (already fine or gone since the scan)`;
}
