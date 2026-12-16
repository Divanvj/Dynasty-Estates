// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { cache } from "react";

import { agentSlug, listedInDirectory } from "@/lib/agent-directory";
import { shownPhone } from "@/lib/agent-phone";
import { sastToday } from "@/lib/practitioner-compliance";

import { testAccountIds } from "./agent-directory";
import { adminApp, adminDb } from "./firebase-admin";

/**
 * Who listed a home (tracker 2.21): a verified property practitioner, or the
 * owner themselves (a private seller or landlord). The listing page used to
 * say "Listing agent: Dynasty Estates, Property Practitioner" on every listing
 * it could not match to the sample agents, which told buyers an agent was
 * involved when the owner had listed the home.
 *
 * Read with the Admin SDK because `practitioners/{uid}` is private to its
 * owner and admins (it holds the certificate number and phone). Only the
 * practitioner's name and agency leave this function, which the Property
 * Practitioners Act expects a listing to show anyway, and (tracker 2.2) the
 * phone the agent chose to show buyers in `agent_contact/{uid}`, never the
 * certificate record's.
 */
export type Lister =
  /**
   * `slug`: their page in the agent directory, while their certificate is current.
   * `phone`: +27…, only when they turned it on and have a directory page.
   */
  | { kind: "agent"; name: string; agency: string | null; slug: string | null; phone: string | null }
  | { kind: "private" }
  /** Could not be read (no admin credentials, or Firestore failed): say nothing either way. */
  | { kind: "unknown" };

export const listerOf = cache(async (ownerId: string | undefined): Promise<Lister> => {
  if (!ownerId) return { kind: "unknown" };
  if (!adminApp()) return { kind: "unknown" };
  try {
    const [snap, contact] = await Promise.all([
      adminDb().doc(`practitioners/${ownerId}`).get(),
      adminDb().doc(`agent_contact/${ownerId}`).get(),
    ]);
    const data = snap.data();
    if (!snap.exists || data?.status !== "verified") return { kind: "private" };
    const name = typeof data.fullName === "string" && data.fullName.trim() ? data.fullName.trim() : null;
    if (!name) return { kind: "private" };
    const agency = typeof data.agencyName === "string" && data.agencyName.trim() ? data.agencyName.trim() : null;
    // A test account has no directory page to link to.
    const slug =
      listedInDirectory(data, sastToday()) && !(await testAccountIds([ownerId])).has(ownerId) ? agentSlug(name, ownerId) : null;
    // Call and WhatsApp follow the same test as the profile link.
    return { kind: "agent", name, agency, slug, phone: slug ? shownPhone(contact.data()) : null };
  } catch (error) {
    console.error("[listing] could not read who listed it:", error instanceof Error ? error.message : error);
    return { kind: "unknown" };
  }
});
