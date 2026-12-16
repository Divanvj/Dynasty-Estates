// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import type { DecodedIdToken, UserRecord } from "firebase-admin/auth";
import { FieldValue, type DocumentReference, type Query, type UpdateData } from "firebase-admin/firestore";

import {
  STRIP_FIELDS,
  confirmationMatches,
  deletionRefusal,
  selfDeletionRefusal,
  signInTooOld,
  withdrawnStatus,
} from "@/lib/account-deletion";

import { actingRole, isDeveloperAccount } from "./claims";
import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import { adminAuth, adminDb } from "./firebase-admin";

/*
  Deleting an account (tracker 2.5, decision 15, owner 7 Dec 2026; the rules
  are in lib/account-deletion.ts). Run from /console/users by a developer, who
  types the account's e-mail address to confirm, or by the person themselves
  from "Delete my account" on the privacy page (deleteOwnAccount), after a
  fresh sign-in. Every step is idempotent, so
  a run that stops part-way can simply be run again: `deleted_accounts/{uid}`
  (server-only, no personal details) says how far it got.

  The data map follows the data export (lib/server/data-export.ts): everything
  a person gave Dynasty, plus the server's own per-person records.
*/

export class DeletionError extends Error {
  constructor(
    message: string,
    public status: 400 | 401 | 403 | 404 | 409 = 400,
    /** "reauth": the person must sign in again before deleting their own account. */
    public code?: "reauth",
  ) {
    super(message);
  }
}

export type DeletionSummary = {
  listingsWithdrawn: number;
  recordsAnonymised: number;
  documentsDeleted: number;
};

const db = () => adminDb();
const CHUNK = 400;

async function inChunks<T>(items: T[], write: (batch: FirebaseFirestore.WriteBatch, item: T) => void): Promise<void> {
  for (let i = 0; i < items.length; i += CHUNK) {
    const batch = db().batch();
    items.slice(i, i + CHUNK).forEach((item) => write(batch, item));
    await batch.commit();
  }
}

async function refs(query: Query): Promise<DocumentReference[]> {
  return (await query.select().get()).docs.map((d) => d.ref);
}

/** Removes the personal fields from records that are kept, and marks them. */
async function anonymise(query: Query, fields: readonly string[]): Promise<number> {
  const found = await refs(query);
  const patch: UpdateData<FirebaseFirestore.DocumentData> = { personDeleted: true };
  for (const f of fields) patch[f] = FieldValue.delete();
  await inChunks(found, (batch, ref) => batch.update(ref, patch));
  return found.length;
}

/** From the developer console: a developer deletes someone else's account. */
export async function deleteAccount(uid: string, typed: unknown, caller: ConsoleCaller): Promise<DeletionSummary> {
  if (!/^[A-Za-z0-9]{1,128}$/.test(uid)) throw new DeletionError("That account was not found.", 404);
  const user = await adminAuth().getUser(uid).catch(() => null);
  if (!user) throw new DeletionError("That account was not found.", 404);

  const refusal = deletionRefusal({ uid, role: actingRole(user.customClaims), developer: isDeveloperAccount(user.customClaims) }, caller.uid);
  if (refusal) throw new DeletionError(refusal, 403);
  if (!confirmationMatches(typed, { email: user.email ?? null, uid })) {
    throw new DeletionError(`Type the account's ${user.email ? "e-mail address" : "id"} exactly to confirm.`, 400);
  }
  return runDeletion(user, { caller });
}

/**
 * "Delete my account" (tracker 2.5): the person deletes their own account.
 * `token` is their verified ID token (revocation already checked). Refused for
 * staff accounts, for an agency principal who still has members, and when the
 * sign-in is more than five minutes old.
 */
export async function deleteOwnAccount(token: DecodedIdToken, typed: unknown): Promise<DeletionSummary> {
  const user = await adminAuth().getUser(token.uid).catch(() => null);
  if (!user) throw new DeletionError("That account was not found.", 404);

  const members = await db().collection("agency_members").where("principalUid", "==", user.uid).count().get();
  const refusal = selfDeletionRefusal({
    role: actingRole(user.customClaims),
    developer: isDeveloperAccount(user.customClaims),
    agencyMembers: members.data().count,
  });
  if (refusal) throw new DeletionError(refusal, 403);
  if (signInTooOld(token.auth_time, Date.now())) {
    throw new DeletionError("For your safety, sign in again, then delete your account within five minutes.", 401, "reauth");
  }
  if (!confirmationMatches(typed, { email: user.email ?? null, uid: user.uid })) {
    throw new DeletionError(`Type your ${user.email ? "e-mail address" : "account id"} exactly to confirm.`, 400);
  }
  return runDeletion(user, { caller: null });
}

/**
 * The deletion itself, shared by both routes. `caller` is the developer for a
 * console deletion, or null when the person deleted their own account.
 */
async function runDeletion(user: UserRecord, by: { caller: ConsoleCaller | null }): Promise<DeletionSummary> {
  const uid = user.uid;
  const { caller } = by;
  const tombstone = db().doc(`deleted_accounts/${uid}`);
  await tombstone.set({ status: "started", startedAt: FieldValue.serverTimestamp(), by: caller?.uid ?? "self" }, { merge: true });

  // 1. Withdraw their listings. The listing records stay (they hold no personal details).
  const listings = await db().collection("properties").where("ownerId", "==", uid).select("status").get();
  const withdraw = listings.docs.filter((d) => withdrawnStatus(String(d.get("status") ?? "")) !== null);
  await inChunks(withdraw, (batch, d) =>
    batch.update(d.ref, { status: "Archived", withdrawnAt: FieldValue.serverTimestamp(), withdrawnReason: "account deleted" }),
  );

  // 2. Records that are part of other people's history: kept, without personal details.
  let anonymised = 0;
  anonymised += await anonymise(db().collection("inquiries").where("userId", "==", uid), STRIP_FIELDS.inquiries);
  anonymised += await anonymise(db().collection("applications").where("applicantId", "==", uid), STRIP_FIELDS.applications);
  anonymised += await anonymise(db().collection("support_requests").where("userId", "==", uid), STRIP_FIELDS.support_requests);
  const practitioner = db().doc(`practitioners/${uid}`);
  if ((await practitioner.get()).exists) {
    const patch: UpdateData<FirebaseFirestore.DocumentData> = { accountDeleted: true };
    for (const f of STRIP_FIELDS.practitioners) patch[f] = FieldValue.delete();
    await practitioner.update(patch);
    anonymised += 1;
  }

  // 3. Everything that is only theirs: deleted.
  const doomed: DocumentReference[] = [
    ...(await refs(db().collection("saved_searches").where("userId", "==", uid))),
    ...(await refs(db().collection("agency_members").where("memberUid", "==", uid))),
    ...(user.email ? await refs(db().collection("agency_invites").where("email", "==", user.email.toLowerCase())) : []),
    // Failed e-mails kept for a resend (console part 4d) hold the address and the text.
    ...(user.email ? await refs(db().collection("mail_retry").where("toEmail", "==", user.email.toLowerCase())) : []),
  ];
  const isPrincipal = (await db().doc(`agencies/${uid}`).get()).exists;
  if (isPrincipal) {
    doomed.push(
      ...(await refs(db().collection("agency_members").where("principalUid", "==", uid))),
      ...(await refs(db().collection("agency_invites").where("principalUid", "==", uid))),
      db().doc(`agencies/${uid}`),
    );
  }
  // agent_contact: the phone an agent chose to show buyers (tracker 2.2).
  for (const c of ["email_prefs", "agent_plans", "agent_contact", "email_verification", "password_resets", "compliance_reminders", "notify_quota"]) {
    doomed.push(db().doc(`${c}/${uid}`));
  }
  await inChunks(doomed, (batch, ref) => batch.delete(ref));
  // Collections and the profile may have subcollections (saved homes): delete those too.
  const collections = await refs(db().collection("collections").where("ownerId", "==", uid));
  for (const ref of collections) await db().recursiveDelete(ref);
  await db().recursiveDelete(db().doc(`users/${uid}`));

  // 4. The sign-in account last, so a failed run can be repeated from the console.
  await adminAuth().deleteUser(uid);

  const summary: DeletionSummary = {
    listingsWithdrawn: withdraw.length,
    recordsAnonymised: anonymised,
    documentsDeleted: doomed.length + collections.length + 1,
  };
  await tombstone.set({ status: "done", doneAt: FieldValue.serverTimestamp(), ...summary }, { merge: true });
  const counts = `${summary.listingsWithdrawn} listing(s) withdrawn, ${summary.recordsAnonymised} record(s) kept without personal details`;
  await recordConsoleEvent(
    caller,
    caller ? "users.delete" : "account.delete.self",
    caller ? `Deleted an account (decision 15): ${counts}` : `An account was deleted by its owner (decision 15): ${counts}`,
    { uid, ...summary },
  );
  // A self-deletion keeps no e-mail address here: the account is gone, and the
  // id alone ties the entry to the tombstone.
  await db().collection("audit_logs").add({
    actorId: caller?.uid ?? uid,
    actorEmail: caller ? (caller.email ?? "unknown") : null,
    action: caller ? "account.delete" : "account.delete.self",
    resource: `users/${uid}`,
    details: `${caller ? "Account deleted from the developer console." : "Account deleted by its owner."} ${summary.listingsWithdrawn} listing(s) withdrawn; ${summary.recordsAnonymised} record(s) kept without personal details; ${summary.documentsDeleted} document(s) deleted.`,
    createdAt: FieldValue.serverTimestamp(),
  });
  return summary;
}
