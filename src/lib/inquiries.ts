import { addDoc, collection, serverTimestamp } from "firebase/firestore";

import { db, isFirebaseConfigured } from "./firebase";
import { requestNotification } from "./notify-client";

export type InquiryKind = "tour" | "viewing" | "message";

export async function createPropertyInquiry({
  userId,
  userEmail,
  propertyId,
  propertyTitle,
  ownerId,
  contactName,
  contactPhone,
  kind,
  notes,
}: {
  userId: string;
  userEmail: string | null;
  propertyId: string;
  propertyTitle: string;
  /** The listing's owner, so they can read the enquiry. Omit when there is none. */
  ownerId?: string;
  contactName?: string;
  contactPhone?: string;
  kind: InquiryKind;
  notes?: string;
}) {
  // Demo mode: no Firebase, so there is nothing to persist to. The caller still
  // gets an id so the UI flow can be exercised.
  if (!isFirebaseConfigured || !db) {
    return `inq_${Date.now()}`;
  }

  // No catch here on purpose. A failed write used to return a synthetic id, which
  // made the button report "enquiry sent" for an enquiry that was never stored.
  // The error must reach the caller so the buyer is told the truth.
  const inquiry = await addDoc(collection(db, "inquiries"), {
    userId,
    userEmail,
    propertyId,
    // Cut to the limits firestore.rules sets (item 2.8), so a long listing
    // title or a pasted message never makes the whole enquiry fail.
    propertyTitle: propertyTitle.slice(0, 300),
    // firestore.rules checks this against the listing's owner. Sample listings
    // and agent profiles have no owner, so the field is left off for them.
    ...(ownerId ? { ownerId } : {}),
    // The form always asked for a name and phone number but never saved them,
    // so whoever read the enquiry had only an email address to reply to.
    contactName: (contactName ?? "").slice(0, 120),
    contactPhone: (contactPhone ?? "").slice(0, 32),
    kind,
    notes: (notes ?? "").slice(0, 2000),
    status: "new",
    createdAt: serverTimestamp(),
  });

  // E-mail the listing's owner. Only when there is one to tell.
  if (ownerId) requestNotification("/api/notify/enquiry", { inquiryId: inquiry.id });

  return inquiry.id;
}
