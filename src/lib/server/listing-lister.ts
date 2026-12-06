// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { cache } from "react";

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
 * Practitioners Act expects a listing to show anyway.
 */
export type Lister =
  | { kind: "agent"; name: string; agency: string | null }
  | { kind: "private" }
  /** Could not be read (no admin credentials, or Firestore failed): say nothing either way. */
  | { kind: "unknown" };

export const listerOf = cache(async (ownerId: string | undefined): Promise<Lister> => {
  if (!ownerId) return { kind: "unknown" };
  if (!adminApp()) return { kind: "unknown" };
  try {
    const snap = await adminDb().doc(`practitioners/${ownerId}`).get();
    const data = snap.data();
    if (!snap.exists || data?.status !== "verified") return { kind: "private" };
    const name = typeof data.fullName === "string" && data.fullName.trim() ? data.fullName.trim() : null;
    if (!name) return { kind: "private" };
    const agency = typeof data.agencyName === "string" && data.agencyName.trim() ? data.agencyName.trim() : null;
    return { kind: "agent", name, agency };
  } catch (error) {
    console.error("[listing] could not read who listed it:", error instanceof Error ? error.message : error);
    return { kind: "unknown" };
  }
});
