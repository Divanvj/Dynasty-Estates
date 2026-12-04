// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue, type Timestamp } from "firebase-admin/firestore";

import {
  INVITE_DAILY_CAP,
  NOTIFY_DAILY_CAP,
  isVerifiedRecipient,
  isVerifiedSender,
  nextQuota,
  resendAllowed,
  sastDayKey,
  type SenderClaims,
} from "@/lib/notify-limits";

import { AdminUnavailableError, adminApp, adminAuth, adminDb } from "./firebase-admin";
import { optOutLink } from "./email-prefs";
import { sendMail, type MailResult } from "./mail";
import { agencyInviteEmail, applicationEmail, enquiryEmail } from "./mail-templates";

/**
 * Notifications that follow a user's own write. The browser saves the record
 * (enquiry, invitation) under firestore.rules as before, then asks the server
 * to e-mail about it. The server re-reads the record, checks the caller is the
 * one who wrote it, and claims it in a transaction so each record is e-mailed
 * at most once however often the request is repeated.
 *
 * Abuse limits (audit item 2.8, lib/notify-limits.ts): the record is always
 * saved and shown in the owner's inbox, but it only triggers an e-mail when
 * the sender has confirmed their address and is under today's cap. Re-sending
 * an invitation to the same address within 24 hours does not e-mail it again.
 * Counters live in the server-only `notify_quota/{uid}` and `invite_sends`.
 */

export class NotifyError extends Error {
  constructor(
    message: string,
    public status: 400 | 401 | 403 | 404 | 503,
  ) {
    super(message);
  }
}

export type Caller = { uid: string; email: string | null; verified: boolean };

export async function signedInCaller(request: Request): Promise<Caller> {
  if (!adminApp()) throw new NotifyError("The server isn't connected to Firebase.", 503);
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new NotifyError("Sign in first.", 401);
  try {
    // checkRevoked: a disabled account, or one an admin signed out, stops
    // sending e-mails at once, not when its hour-long ID token expires
    // (audit finding S9). Same check as the console and admin routes.
    const decoded = await adminAuth().verifyIdToken(token, true);
    return { uid: decoded.uid, email: decoded.email ?? null, verified: isVerifiedSender(decoded as SenderClaims) };
  } catch (error) {
    if (error instanceof AdminUnavailableError) throw new NotifyError("The server isn't connected to Firebase.", 503);
    throw new NotifyError("Your session has expired. Sign in again.", 401);
  }
}

type Outcome = { status: MailResult["status"] | "already" | "no_recipient" };

/**
 * Claims the record for notifying. Returns its data, or null when it was
 * already claimed. `check` throws when the caller may not notify about it.
 */
async function claim(path: string, field: string, check: (data: FirebaseFirestore.DocumentData) => void) {
  const ref = adminDb().doc(path);
  return adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new NotifyError("Not found.", 404);
    const data = snap.data()!;
    check(data);
    if (data[field]) return null;
    tx.update(ref, { [field]: { claimedAt: FieldValue.serverTimestamp(), status: "sending" } });
    return data;
  });
}

async function record(path: string, field: string, status: string, detail?: string) {
  await adminDb()
    .doc(path)
    .update({ [field]: { claimedAt: FieldValue.serverTimestamp(), status, ...(detail ? { detail: detail.slice(0, 300) } : {}) } })
    .catch((error) => console.error("[notify] could not record the outcome:", error));
}

/** Counts one send against the caller's daily cap; false once today's cap is used up. */
async function takeQuota(uid: string, kind: "notify" | "invite"): Promise<boolean> {
  const ref = adminDb().doc(`notify_quota/${uid}`);
  const today = sastDayKey(new Date());
  return adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const { allowed, quota } = nextQuota(snap.get(kind) ?? null, today, kind === "invite" ? INVITE_DAILY_CAP : NOTIFY_DAILY_CAP);
    if (allowed) tx.set(ref, { [kind]: quota, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return allowed;
  });
}

/**
 * Null when the caller may trigger this e-mail; otherwise records on the
 * record why it was not sent and returns the outcome to report.
 */
async function senderBlocked(caller: Caller, path: string, field: string, kind: "notify" | "invite"): Promise<Outcome | null> {
  // The ID token can be up to an hour old: someone who confirmed their address
  // on another device since it was issued is confirmed in Auth already.
  const confirmed = caller.verified || isVerifiedRecipient((await adminAuth().getUser(caller.uid).catch(() => null)) ?? { emailVerified: false });
  if (!confirmed) {
    await record(path, field, "skipped", "The sender has not confirmed their e-mail address yet.");
    return { status: "skipped" };
  }
  if (!(await takeQuota(caller.uid, kind))) {
    await record(path, field, "skipped", "The sender reached today's e-mail limit.");
    return { status: "skipped" };
  }
  return null;
}

/** E-mails a listing's owner about a new enquiry, sent by the caller. */
export async function notifyEnquiry(caller: Caller, inquiryId: string): Promise<Outcome> {
  const path = `inquiries/${inquiryId}`;
  const data = await claim(path, "ownerNotify", (d) => {
    if (d.userId !== caller.uid) throw new NotifyError("Only the buyer who sent this enquiry can do this.", 403);
  });
  if (!data) return { status: "already" };

  const ownerId = typeof data.ownerId === "string" ? data.ownerId : "";
  if (!ownerId) {
    await record(path, "ownerNotify", "no_recipient", "The listing has no owner (sample listing or agent profile).");
    return { status: "no_recipient" };
  }
  const owner = await adminAuth().getUser(ownerId).catch(() => null);
  if (!owner?.email || owner.disabled) {
    await record(path, "ownerNotify", "no_recipient", "The owner has no e-mail address or is disabled.");
    return { status: "no_recipient" };
  }
  const blocked = await senderBlocked(caller, path, "ownerNotify", "notify");
  if (blocked) return blocked;
  // The title comes from the listing itself, not from the buyer's copy of it.
  const listingId = String(data.propertyId ?? "");
  const listing = listingId ? (await adminDb().doc(`properties/${listingId}`).get()).data() : undefined;
  const role = owner.customClaims?.role;
  const inboxPath = role === "agent" || role === "admin" ? "/agent/enquiries" : "/seller/portal";

  const mail = enquiryEmail({
    listingTitle: String(listing?.title ?? data.propertyTitle ?? ""),
    listingId,
    kind: String(data.kind ?? "message"),
    buyerName: String(data.contactName ?? ""),
    // The verified address on the buyer's session, not a field they typed.
    buyerEmail: caller.email,
    buyerPhone: String(data.contactPhone ?? ""),
    notes: String(data.notes ?? ""),
    inboxPath,
    optOut: optOutLink(ownerId, "enquiryEmails"),
  });
  const result = await sendMail({
    kind: "enquiry",
    // The owner may have turned these off (/alerts, or the link in the e-mail).
    optOut: { uid: ownerId, pref: "enquiryEmails" },
    to: { email: owner.email, name: owner.displayName ?? undefined },
    replyTo: caller.email ? { email: caller.email, name: String(data.contactName ?? "") || undefined } : undefined,
    ref: `inquiries/${inquiryId}`,
    ...mail,
  });
  await record(path, "ownerNotify", result.status, result.status === "skipped" ? result.reason : result.status === "failed" ? result.error : undefined);
  return { status: result.status };
}

/** E-mails a listing's owner about a new tenancy application, filed by the caller. */
export async function notifyApplication(caller: Caller, applicationId: string): Promise<Outcome> {
  const path = `applications/${applicationId}`;
  const data = await claim(path, "ownerNotify", (d) => {
    if (d.applicantId !== caller.uid) throw new NotifyError("Only the tenant who filed this application can do this.", 403);
  });
  if (!data) return { status: "already" };

  const ownerId = typeof data.ownerId === "string" ? data.ownerId : "";
  if (!ownerId) {
    await record(path, "ownerNotify", "no_recipient", "The listing has no owner (sample listing).");
    return { status: "no_recipient" };
  }
  const owner = await adminAuth().getUser(ownerId).catch(() => null);
  if (!owner?.email || owner.disabled) {
    await record(path, "ownerNotify", "no_recipient", "The owner has no e-mail address or is disabled.");
    return { status: "no_recipient" };
  }
  const blocked = await senderBlocked(caller, path, "ownerNotify", "notify");
  if (blocked) return blocked;
  // The title comes from the listing itself, not from the tenant's copy of it.
  const listingId = String(data.propertyId ?? "");
  const listing = listingId ? (await adminDb().doc(`properties/${listingId}`).get()).data() : undefined;
  const role = owner.customClaims?.role;
  const inboxPath = role === "agent" || role === "admin" ? "/agent/enquiries#applications" : "/seller/portal#applications";

  const mail = applicationEmail({
    listingTitle: String(listing?.title ?? data.propertyTitle ?? ""),
    listingId,
    reference: `DY-TEN-${applicationId.slice(-6).toUpperCase()}`,
    applicantName: String(data.fullName ?? ""),
    // The verified address on the tenant's session, not a field they typed.
    applicantEmail: caller.email,
    applicantPhone: String(data.phone ?? ""),
    occupationDate: String(data.occupationDate ?? ""),
    leaseTerm: String(data.leaseTerm ?? ""),
    inboxPath,
    optOut: optOutLink(ownerId, "enquiryEmails"),
  });
  const result = await sendMail({
    kind: "tenant_application",
    optOut: { uid: ownerId, pref: "enquiryEmails" },
    to: { email: owner.email, name: owner.displayName ?? undefined },
    replyTo: caller.email ? { email: caller.email, name: String(data.fullName ?? "") || undefined } : undefined,
    ref: path,
    ...mail,
  });
  await record(path, "ownerNotify", result.status, result.status === "skipped" ? result.reason : result.status === "failed" ? result.error : undefined);
  return { status: result.status };
}

/** E-mails the agent a principal (the caller) just invited. */
export async function notifyAgencyInvite(caller: Caller, inviteId: string): Promise<Outcome> {
  if (!inviteId.startsWith(`${caller.uid}_`)) throw new NotifyError("Only the agency that sent this invitation can do this.", 403);
  const path = `agency_invites/${inviteId}`;
  const data = await claim(path, "notified", (d) => {
    if (d.principalUid !== caller.uid) throw new NotifyError("Only the agency that sent this invitation can do this.", 403);
  });
  if (!data) return { status: "already" };
  const email = typeof data.email === "string" ? data.email : "";
  if (!email) {
    await record(path, "notified", "no_recipient");
    return { status: "no_recipient" };
  }
  // Withdrawing and re-sending an invitation makes a new record; the address
  // still gets at most one invitation e-mail a day from this agency.
  const sentRef = adminDb().doc(`invite_sends/${inviteId}`);
  const lastSent = (await sentRef.get()).get("lastSentAt") as Timestamp | undefined;
  if (!resendAllowed(lastSent ? lastSent.toMillis() : null, Date.now())) {
    await record(path, "notified", "skipped", "This address was sent an invitation in the last 24 hours.");
    return { status: "skipped" };
  }
  const blocked = await senderBlocked(caller, path, "notified", "invite");
  if (blocked) return blocked;
  const principal = await adminAuth().getUser(caller.uid).catch(() => null);
  const mail = agencyInviteEmail({ agencyName: String(data.agencyName ?? ""), principalName: principal?.displayName ?? null });
  const result = await sendMail({
    kind: "agency_invite",
    to: { email },
    replyTo: principal?.email ? { email: principal.email, name: principal.displayName ?? undefined } : undefined,
    ref: path,
    ...mail,
  });
  if (result.status === "sent") await sentRef.set({ lastSentAt: FieldValue.serverTimestamp() }).catch(() => undefined);
  await record(path, "notified", result.status, result.status === "skipped" ? result.reason : result.status === "failed" ? result.error : undefined);
  return { status: result.status };
}
