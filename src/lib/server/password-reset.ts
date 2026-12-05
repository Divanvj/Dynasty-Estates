// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue, Timestamp } from "firebase-admin/firestore";

import { SITE_URL } from "@/lib/site-url";

import { isUndeliverable } from "./email-verification";
import { adminAuth, adminDb } from "./firebase-admin";
import { sendMail, type MailResult } from "./mail";
import { passwordResetEmail } from "./mail-templates";

/**
 * "Send password reset" in /console/users (console design, part 2).
 *
 * Firebase's own reset link, generated with the Admin SDK and sent in a
 * Dynasty e-mail through the mail module, so it is logged in mail_log. The
 * link never leaves the server: the console sees only whether it was sent.
 * Only e-mail-and-password accounts have a password to reset; Google and
 * phone accounts are told why it does not apply.
 *
 * `password_resets/{uid}` (server-only, no client rule) spaces sends out, so
 * a double click cannot fill someone's inbox.
 */

const COLLECTION = "password_resets";
const GAP_MS = 5 * 60_000;

export type ResetOutcome =
  | { status: MailResult["status"]; reason?: string }
  | { status: "no_email" | "not_password_account" | "undeliverable" | "disabled" | "too_soon" };

export function canResetPassword(user: { email?: string | null; disabled?: boolean; providerData: Array<{ providerId: string }> }): boolean {
  return Boolean(user.email) && !user.disabled && user.providerData.some((p) => p.providerId === "password") && !isUndeliverable(user.email ?? "");
}

async function resetLink(email: string): Promise<string> {
  try {
    return await adminAuth().generatePasswordResetLink(email, { url: `${SITE_URL}/auth/login` });
  } catch (error) {
    // Firebase only returns to an authorised domain; a local SITE_URL may be
    // refused. The link still resets the password without the return page.
    console.warn("[password-reset] link with return page refused, sending without it:", error);
    return adminAuth().generatePasswordResetLink(email);
  }
}

export async function sendPasswordReset(uid: string): Promise<ResetOutcome> {
  const user = await adminAuth().getUser(uid);
  if (!user.email) return { status: "no_email" };
  if (user.disabled) return { status: "disabled" };
  if (!user.providerData.some((p) => p.providerId === "password")) return { status: "not_password_account" };
  if (isUndeliverable(user.email)) return { status: "undeliverable" };

  const ref = adminDb().collection(COLLECTION).doc(uid);
  const allowed = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const last = snap.data()?.lastSentAt;
    if (last instanceof Timestamp && Date.now() - last.toMillis() < GAP_MS) return false;
    tx.set(ref, { uid, lastSentAt: FieldValue.serverTimestamp(), sent: FieldValue.increment(1) }, { merge: true });
    return true;
  });
  if (!allowed) return { status: "too_soon" };

  const link = await resetLink(user.email);
  const mail = passwordResetEmail({ name: user.displayName ?? null, link });
  const result = await sendMail({ kind: "password_reset", to: { email: user.email, name: user.displayName ?? undefined }, ref: `auth/${uid}`, ...mail });
  await ref.set({ lastResult: result.status }, { merge: true }).catch(() => undefined);
  return result.status === "skipped" ? { status: "skipped", reason: result.reason } : { status: result.status };
}

/** Plain words for each outcome, shown in the console. */
export function resetOutcomeText(outcome: ResetOutcome): string {
  switch (outcome.status) {
    case "sent":
      return "Password reset e-mail sent. The link works once and expires after an hour.";
    case "skipped":
      return `Not sent: ${"reason" in outcome && outcome.reason ? outcome.reason : "the mail module skipped it."}`;
    case "failed":
      return "The mail provider refused the e-mail. The details are in /console/email.";
    case "no_email":
      return "This account has no e-mail address.";
    case "disabled":
      return "This account is disabled. Enable it first.";
    case "not_password_account":
      return "This account signs in with Google or a phone number, so it has no password to reset.";
    case "undeliverable":
      return "This is a test address that cannot receive e-mail.";
    case "too_soon":
      return "A reset e-mail went to this account less than 5 minutes ago.";
  }
}
