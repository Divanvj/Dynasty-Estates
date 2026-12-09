// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import type { UserRecord } from "firebase-admin/auth";
import type { DocumentReference } from "firebase-admin/firestore";

import type { FixableCheck } from "@/lib/integrity-fixes";

import { accountRole } from "./claims";
import { adminAuth, adminDb } from "./firebase-admin";

/**
 * The one-click integrity fixes (console part 4d). Every record is checked
 * again here before anything is written: the scan the developer looked at may
 * be minutes old, and a record that is fine now is left alone ("skipped").
 * The rules for which fixes exist, and what each says first, are in
 * lib/integrity-fixes.ts.
 */

export type FixOutcome = { check: FixableCheck; fixed: number; skipped: number };

const db = () => adminDb();

/** Auth accounts by uid, 100 per lookup (the Admin SDK's limit). Missing uids are simply absent. */
async function accountsByUid(uids: string[]): Promise<Map<string, UserRecord>> {
  const found = new Map<string, UserRecord>();
  for (let i = 0; i < uids.length; i += 100) {
    const { users } = await adminAuth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const u of users) found.set(u.uid, u);
  }
  return found;
}

async function getAll(refs: DocumentReference[]) {
  return refs.length ? db().getAll(...refs) : [];
}

/** Photo fingerprints whose listing is gone: deleted. */
async function removeOrphanFingerprints(ids: string[]): Promise<FixOutcome> {
  const snaps = await getAll(ids.map((id) => db().collection("photo_fingerprints").doc(id)));
  const listingIds = [...new Set(snaps.filter((s) => s.exists).map((s) => String(s.get("listingId") ?? "")).filter(Boolean))];
  const listings = await getAll(listingIds.map((id) => db().collection("properties").doc(id)));
  const live = new Set(listings.filter((s) => s.exists).map((s) => s.id));
  const doomed = snaps.filter((s) => s.exists && !live.has(String(s.get("listingId") ?? "")));
  for (let i = 0; i < doomed.length; i += 400) {
    const batch = db().batch();
    for (const s of doomed.slice(i, i + 400)) batch.delete(s.ref);
    await batch.commit();
  }
  return { check: "fingerprint-orphans", fixed: doomed.length, skipped: ids.length - doomed.length };
}

/**
 * Accounts with no users/{uid} profile: one is created from the Auth account,
 * with the same fields sign-up writes. `create` fails if a profile appeared in
 * the meantime, and that account is counted as skipped.
 */
async function createMissingProfiles(uids: string[]): Promise<FixOutcome> {
  const accounts = await accountsByUid(uids);
  let fixed = 0;
  for (const uid of uids) {
    const user = accounts.get(uid);
    if (!user) continue;
    const now = new Date().toISOString();
    const created = Date.parse(user.metadata.creationTime);
    try {
      await db()
        .collection("users")
        .doc(uid)
        .create({
          uid,
          email: user.email ?? null,
          phone: user.phoneNumber ?? null,
          displayName: user.displayName ?? null,
          role: accountRole(user.customClaims) ?? "buyer",
          createdAt: Number.isFinite(created) ? new Date(created).toISOString() : now,
          updatedAt: now,
        });
      fixed += 1;
    } catch (error) {
      // 6 = ALREADY_EXISTS: the person signed in and wrote their own profile.
      if ((error as { code?: unknown }).code !== 6) throw error;
    }
  }
  return { check: "auth-no-profile", fixed, skipped: uids.length - fixed };
}

/** Profiles whose role disagrees with the account's claim: the profile follows the claim. */
async function matchProfileRoles(uids: string[]): Promise<FixOutcome> {
  const accounts = await accountsByUid(uids);
  const snaps = await getAll(uids.map((uid) => db().collection("users").doc(uid)));
  let fixed = 0;
  for (const snap of snaps) {
    const user = accounts.get(snap.id);
    if (!user || !snap.exists) continue;
    const role = accountRole(user.customClaims) ?? "buyer";
    if (String(snap.get("role") ?? "") === role) continue;
    await snap.ref.update({ role, updatedAt: new Date().toISOString() });
    fixed += 1;
  }
  return { check: "role-mismatch", fixed, skipped: uids.length - fixed };
}

export async function applyIntegrityFix(check: FixableCheck, ids: string[]): Promise<FixOutcome> {
  switch (check) {
    case "fingerprint-orphans":
      return removeOrphanFingerprints(ids);
    case "auth-no-profile":
      return createMissingProfiles(ids);
    case "role-mismatch":
      return matchProfileRoles(ids);
  }
}
