// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { listedInDirectory } from "@/lib/agent-directory";
import { contactUpdate, formatSaPhone, isMobile, parseSaPhone, shownPhone } from "@/lib/agent-phone";
import { sastToday } from "@/lib/practitioner-compliance";

import { testAccountIds } from "./agent-directory";
import { adminDb } from "./firebase-admin";
import { NotifyError } from "./notify";

/**
 * An agent's public phone (tracker 2.2): the number buyers may call or
 * WhatsApp, kept in `agent_contact/{uid}` (pure rules in lib/agent-phone.ts).
 * Only this module writes it; firestore.rules lets no browser write it.
 */

/** What the agent's settings show (GET and PUT /api/account/phone). */
export type PhoneSettings = {
  /** Saved number as 082 123 4567, or "". */
  phone: string;
  showPhone: boolean;
  /** WhatsApp is offered for a mobile number only. */
  whatsapp: boolean;
  /** Buyers see the number right now. */
  visible: boolean;
  /** Why buyers don't see a number that is turned on. */
  note: string | null;
  /** The certificate record's number, to fill the field the first time. Never shown to buyers on its own. */
  certificatePhone: string;
};

/** The number buyers may see for this account, or null. The caller decides whether the agent is listed. */
export async function shownPhoneFor(uid: string): Promise<string | null> {
  const snap = await adminDb().doc(`agent_contact/${uid}`).get();
  return shownPhone(snap.data());
}

export async function phoneSettingsFor(uid: string): Promise<PhoneSettings> {
  const db = adminDb();
  const [contact, practitioner] = await Promise.all([db.doc(`agent_contact/${uid}`).get(), db.doc(`practitioners/${uid}`).get()]);
  const saved = parseSaPhone(contact.get("phone"));
  const showPhone = contact.get("showPhone") === true && Boolean(saved);
  // The same test as the directory and listerOf(): buyers see the number where they see the agent's page.
  const current = listedInDirectory(practitioner.data(), sastToday());
  const testAccount = current && (await testAccountIds([uid])).has(uid);
  const certificate = parseSaPhone(practitioner.get("phone"));
  return {
    phone: saved ? formatSaPhone(saved.e164) : "",
    showPhone,
    whatsapp: saved ? isMobile(saved.e164) : false,
    visible: showPhone && current && !testAccount,
    note: !showPhone
      ? null
      : !current
        ? "Buyers see your number only while Dynasty has verified your certificate and it is current."
        : testAccount
          ? "This is a test account, so buyers never see its number."
          : null,
    certificatePhone: certificate ? formatSaPhone(certificate.e164) : "",
  };
}

/**
 * Saves the number and whether to show it. Only a verified practitioner may
 * turn it on; anyone may turn theirs off or keep a number hidden for later.
 */
export async function savePhoneSettings(uid: string, body: unknown): Promise<PhoneSettings> {
  const update = contactUpdate(body);
  if ("error" in update) throw new NotifyError(update.error, 400);
  if (update.showPhone) {
    const practitioner = await adminDb().doc(`practitioners/${uid}`).get();
    if (practitioner.get("status") !== "verified") {
      throw new NotifyError("Only agents whose certificate Dynasty has verified can show a number to buyers.", 403);
    }
  }
  await adminDb().doc(`agent_contact/${uid}`).set({ ...update, updatedAt: FieldValue.serverTimestamp() });
  return phoneSettingsFor(uid);
}
