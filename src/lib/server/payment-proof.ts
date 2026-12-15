// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

import { formatDate } from "@/lib/formatters";
import { LISTING_ID_PATTERN } from "@/lib/listing-stats";
import { asCoverRecord, coverState, coverWords, isBillStatus, PROOF_MAX_BYTES, PROOF_PATH, PROOF_TYPES, setBillStatus } from "@/lib/payments";
import { agentPlans, listingPackages } from "@/lib/pricing";

import { AGENT_PLANS } from "./agent-plans";
import { adminApp, adminAuth, adminDb } from "./firebase-admin";
import { alertRecipients, sendMail } from "./mail";
import { paymentAdminEmail, paymentUpdateEmail } from "./mail-templates";
import { PACKAGES, PaymentError } from "./payments";
import { bucketName } from "./storage-cleanup";

/*
  Proof of payment (lister console A3, design section 6.10). The lister has
  uploaded the file into their own folder, payments/<uid>/ (storage.rules);
  this attaches it to their package or plan. The status moves to "Proof of
  payment received", which doesn't put anything live by itself: an admin
  checks it, then marks it paid or allows it while the payment clears.
*/

export type ProofCaller = { uid: string; email: string | null };

export type StoredProof = { path: string; name: string; contentType: string; size: number; at: string; by: string };

/** The file as stored, or null when there is none. */
async function storedFile(path: string): Promise<{ contentType: string; size: number } | null> {
  try {
    const [meta] = await getStorage(adminApp()!).bucket(bucketName()).file(path).getMetadata();
    return { contentType: String(meta.contentType ?? ""), size: Number(meta.size ?? 0) };
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/** Attaches an uploaded proof to the caller's package (`kind` "package", the listing id) or plan ("plan", their uid). */
export async function attachProof(kind: unknown, id: unknown, path: unknown, name: unknown, caller: ProofCaller, now = new Date()): Promise<{ label: string; next: string }> {
  if (kind !== "package" && kind !== "plan") throw new PaymentError("Say whether it is for a package or a plan.");
  if (typeof id !== "string" || !LISTING_ID_PATTERN.test(id)) throw new PaymentError("Send the listing or plan this payment is for.");
  const match = typeof path === "string" ? PROOF_PATH.exec(path) : null;
  if (!match || match[1] !== caller.uid) throw new PaymentError("Upload the file to your own payments folder first.");
  const fileName = (typeof name === "string" ? name.trim().slice(0, 120) : "") || "Proof of payment";
  if (kind === "plan" && id !== caller.uid) throw new PaymentError("That plan isn't yours.", 403);

  const file = await storedFile(match[0]);
  if (!file) throw new PaymentError("The file didn't finish uploading. Try again.");
  if (!PROOF_TYPES[file.contentType] || file.size >= PROOF_MAX_BYTES) throw new PaymentError("Proof of payment must be a PDF or a picture, smaller than 10 MB.");

  const db = adminDb();
  const ref = db.collection(kind === "package" ? PACKAGES : AGENT_PLANS).doc(id);
  const listingRef = db.doc(`properties/${id}`);
  const by = caller.email ?? caller.uid;
  const { record, title } = await db.runTransaction(async (tx) => {
    const [snap, listing] = await Promise.all([tx.get(ref), kind === "package" ? tx.get(listingRef) : Promise.resolve(null)]);
    const data = snap.data();
    if (kind === "package" && data && data.ownerId !== caller.uid) throw new PaymentError("That listing isn't yours.", 403);
    if (!data || !isBillStatus(data.status)) {
      if (data?.status === "active") throw new PaymentError("Your plan is paid for already. If you paid for more time, reply to your invoice e-mail.", 409);
      throw new PaymentError(kind === "package" ? "Choose a package for this listing first." : "There's no bill for a plan yet.", 404);
    }
    const current = asCoverRecord(data);
    if (current.status === "paid" || current.status === "free") {
      throw new PaymentError("This is paid for already. If you paid for more time, reply to your invoice e-mail.", 409);
    }
    const proofs = Array.isArray(data.proofs) ? (data.proofs as StoredProof[]) : [];
    if (proofs.some((p) => p.path === match[0])) throw new PaymentError("That file is attached already.", 409);
    // A second file while one is being checked is added to it; the status and any clearing date stay.
    const next =
      current.status === "proof_uploaded"
        ? { ...current, history: [...current.history, { at: now.toISOString(), by, from: current.status, to: current.status, note: `Another proof of payment: ${fileName}` }] }
        : (() => {
            const moved = setBillStatus(current, "proof_uploaded", { by, note: `Proof of payment uploaded: ${fileName}`, clearingUntil: null }, now);
            if (!moved.ok) throw new PaymentError(moved.error);
            return moved.record;
          })();
    const proof: StoredProof = { path: match[0], name: fileName, contentType: file.contentType, size: file.size, at: now.toISOString(), by };
    tx.update(ref, {
      status: next.status,
      clearingUntil: next.clearingUntil,
      history: next.history,
      proofs: FieldValue.arrayUnion(proof),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: by,
    });
    return { record: next, title: kind === "package" ? String(listing?.get("title") ?? "a listing") : null };
  });

  const resource = `${kind === "package" ? PACKAGES : AGENT_PLANS}/${id}`;
  await db.collection("audit_logs").add({
    actorId: caller.uid,
    actorEmail: caller.email ?? "unknown",
    action: "payment.proof",
    resource,
    details: `Proof of payment uploaded: ${fileName} (${match[0]}).`,
    createdAt: FieldValue.serverTimestamp(),
  });

  const item = record.item;
  const itemName =
    item?.kind === "package"
      ? (listingPackages.find((p) => p.id === item.packageId)?.name ?? item.packageId)
      : item?.kind === "plan"
        ? `the ${agentPlans.find((p) => p.id === item.planId)?.name ?? item.planId} plan`
        : "a plan";
  const what = kind === "package" ? `${itemName} for “${title}”` : itemName;
  const words = coverWords(coverState(record, now), formatDate, item?.kind);

  // The admins check it; the lister gets a receipt. A failed e-mail is logged in mail_log, not thrown.
  const user = await adminAuth().getUser(caller.uid).catch(() => null);
  const lister = user?.displayName || user?.email || "A lister";
  const adminMail = paymentAdminEmail({ lister, what, fileName });
  for (const to of alertRecipients()) await sendMail({ kind: "payment_admin", to: { email: to }, ref: resource, ...adminMail });
  if (user?.email) {
    const mail = paymentUpdateEmail({
      name: user.displayName ?? null,
      what: kind === "package" ? `Your package for “${title}”` : `Your ${itemName.replace(/^the /, "")}`,
      change: `We received ${fileName}`,
      label: words.label,
      next: words.next,
      path: kind === "package" ? "/seller/account" : "/agent/profile",
    });
    await sendMail({ kind: "payment_update", to: { email: user.email }, ref: resource, ...mail });
  }
  return words;
}
