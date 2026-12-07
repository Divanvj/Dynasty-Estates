// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { daysUntil } from "@/lib/practitioner-compliance";

import { actingRole, claimsForRole, isDeveloperAccount } from "./claims";
import { adminAuth, adminDb } from "./firebase-admin";

/**
 * A decision on a practitioner application (PLAN.md Phase F, F3), shared by
 * /admin/agents (/api/admin/practitioners) and the console's Enquiries
 * (/api/console/enquiries), so both apply the same checks and record it the
 * same way.
 *
 * Verify: the application must be pending and its certificate unexpired; it is
 * marked verified, and an account that is not yet an agent gets the `agent`
 * role claim (and the profile's display mirror). Admin and developer accounts
 * keep their role: they already reach the agent console, and claimsForRole
 * would strip a developer's flag. Reject needs a note, which the applicant
 * sees. Both file an append-only audit_logs entry.
 */

export class PractitionerDecisionError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 404 | 409,
  ) {
    super(message);
  }
}

export type PractitionerDecision = "verify" | "reject";

export async function decidePractitioner(
  uid: string,
  decision: PractitionerDecision,
  rawNote: string,
  caller: { uid: string; email: string | null },
): Promise<{ status: "verified" | "rejected"; roleChange: { from: string | null; to: string } | null }> {
  const note = rawNote.trim().slice(0, 500);
  if (!uid || !/^[A-Za-z0-9]{1,128}$/.test(uid)) throw new PractitionerDecisionError("Send the account and a decision (verify or reject).", 400);
  if (uid === caller.uid) throw new PractitionerDecisionError("Someone else has to decide your own application.", 403);
  if (decision === "reject" && !note) throw new PractitionerDecisionError("Say why, so the applicant knows what to fix.", 400);

  const ref = adminDb().collection("practitioners").doc(uid);
  const snap = await ref.get();
  const data = snap.data();
  if (!snap.exists || !data) throw new PractitionerDecisionError("That application no longer exists.", 404);
  if (data.status !== "pending") throw new PractitionerDecisionError("That application was already decided. Refresh the list.", 409);
  const left = daysUntil(String(data.ffcExpiry ?? ""));
  if (decision === "verify" && (left === null || left < 0)) {
    throw new PractitionerDecisionError("This certificate has expired. Reject it and ask for the current one.", 409);
  }

  let roleChange: { from: string | null; to: string } | null = null;
  if (decision === "verify") {
    const user = await adminAuth().getUser(uid);
    const current = actingRole(user.customClaims);
    if (!isDeveloperAccount(user.customClaims) && current !== "agent" && current !== "admin") {
      await adminAuth().setCustomUserClaims(uid, claimsForRole(user.customClaims, "agent"));
      await adminDb().collection("users").doc(uid).set({ role: "agent", updatedAt: new Date().toISOString() }, { merge: true });
      roleChange = { from: current, to: "agent" };
    }
  }

  const now = FieldValue.serverTimestamp();
  await ref.update({
    status: decision === "verify" ? "verified" : "rejected",
    verifiedAt: decision === "verify" ? now : FieldValue.delete(),
    verifiedBy: caller.uid,
    decisionNote: note,
  });
  await adminDb()
    .collection("audit_logs")
    .add({
      actorId: caller.uid,
      actorEmail: caller.email,
      action: decision === "verify" ? "practitioner.verify" : "practitioner.reject",
      resource: `practitioners/${uid}`,
      // A sentence, as moderation writes it: the audit page shows it as text.
      details: [
        `${String(data.fullName ?? "Applicant")}, FFC ${String(data.ffcNumber ?? "")}, expires ${String(data.ffcExpiry ?? "")}.`,
        roleChange ? `Agent access granted (was ${roleChange.from ?? "no role"}).` : "",
        note ? `Reason: ${note}` : "",
      ]
        .filter(Boolean)
        .join(" "),
      createdAt: now,
    });

  return { status: decision === "verify" ? "verified" : "rejected", roleChange };
}
