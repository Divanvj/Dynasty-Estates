// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { DEFAULT_PLAN_ID, isLive, resolvePlan, type PlanRecord, type PlanScope } from "@/lib/agent-plans";
import { coverFromStored, GRACE_DAYS, planRecordFromCover, setBillStatus, setCoverDates, type BillItem, type CoverRecord } from "@/lib/payments";
import { agentPlans } from "@/lib/pricing";

import { actingRole, isDeveloperAccount } from "./claims";
import { adminAuth, adminDb } from "./firebase-admin";

/*
  Agent plans on the server (tracker 2.15). `agent_plans/{uid}` is written only
  here (admins set a plan once its invoice is paid); the rules let an agent read
  their own. The facts are gathered here and the decision is made by the pure
  rules in lib/agent-plans.ts.
*/

export const AGENT_PLANS = "agent_plans";

/** The plan in force: a plan with payment cover (lister console A3) counts only while covered. */
export async function readPlanRecord(uid: string, now = new Date()): Promise<PlanRecord | null> {
  const data = (await adminDb().collection(AGENT_PLANS).doc(uid).get()).data();
  return data ? planRecordFromCover(data, now) : null;
}

/** The agency this agent belongs to as a member (not as its principal), if any. */
async function agencyOf(uid: string): Promise<string | null> {
  const snap = await adminDb().collection("agency_members").where("memberUid", "==", uid).limit(1).get();
  const principal = snap.docs[0]?.get("principalUid");
  return typeof principal === "string" ? principal : null;
}

export async function planScopeFor(uid: string): Promise<PlanScope> {
  const [user, practitioner, own, principalUid] = await Promise.all([
    adminAuth().getUser(uid),
    adminDb().doc(`practitioners/${uid}`).get(),
    readPlanRecord(uid),
    agencyOf(uid),
  ]);
  const agency = principalUid ? { principalUid, plan: await readPlanRecord(principalUid) } : null;
  return resolvePlan(
    {
      developer: isDeveloperAccount(user.customClaims),
      role: actingRole(user.customClaims),
      verifiedPractitioner: practitioner.get("status") === "verified",
    },
    own,
    agency,
    agentPlans,
  );
}

/** The accounts whose live listings count towards this plan. */
export async function countedOwners(uid: string, plan: PlanScope): Promise<string[]> {
  if (plan.kind !== "plan" || plan.scope !== "agency" || !plan.principalUid) return [uid];
  const members = await adminDb().collection("agency_members").where("principalUid", "==", plan.principalUid).get();
  return [...new Set([plan.principalUid, ...members.docs.map((d) => String(d.get("memberUid")))])];
}

/**
 * Live listings counting towards this owner's plan, leaving out `exceptId`
 * (the listing being approved). Read per owner and filtered here, so no
 * composite index is needed; an agent has at most a few hundred listings.
 */
export async function liveCountFor(uid: string, plan: PlanScope, exceptId?: string): Promise<number> {
  const owners = await countedOwners(uid, plan);
  const snaps = await Promise.all(owners.map((o) => adminDb().collection("properties").where("ownerId", "==", o).select("status").get()));
  return snaps.reduce((n, snap) => n + snap.docs.filter((d) => d.id !== exceptId && isLive(String(d.get("status") ?? ""))).length, 0);
}

export class PlanInputError extends Error {}

/** An agent's plan as a cover record; one recorded before A3 reads as paid with no end. */
export async function readPlanCover(uid: string): Promise<CoverRecord | null> {
  return coverFromStored((await adminDb().collection(AGENT_PLANS).doc(uid).get()).data());
}

/**
 * Records a paid plan for `months` (1, 3, 6 or 12), or with planId null ends
 * the plan now. The plan is a cover record (lib/payments.ts): another period
 * of the same plan runs on from the end of the one in force. Read and written
 * in one transaction, merged, so its proofs and history stay. Returns the plan
 * now in force; the caller then puts covered listings live
 * (server/payments.ts setPlanAndPublish).
 */
export async function setAgentPlan(
  uid: string,
  planId: string | null,
  liveListings: number | null,
  months: number,
  by: { uid: string; email: string | null },
): Promise<PlanScope> {
  if (!/^[A-Za-z0-9]{1,128}$/.test(uid)) throw new PlanInputError("That account was not found.");
  const plan = planId === null ? null : agentPlans.find((p) => p.id === planId);
  if (planId !== null && !plan) throw new PlanInputError("Unknown plan.");
  if (plan && plan.liveListings === null && liveListings !== null && !(Number.isInteger(liveListings) && liveListings > 0 && liveListings <= 100_000)) {
    throw new PlanInputError("Enter the number of live listings agreed in the contract.");
  }
  const ref = adminDb().collection(AGENT_PLANS).doc(uid);
  const now = new Date();
  const before = await readPlanRecord(uid, now);
  const who = by.email ?? by.uid;
  const from = before?.status === "active" ? before.planId : DEFAULT_PLAN_ID;
  const details = await adminDb().runTransaction(async (tx): Promise<string | null> => {
    const cover = coverFromStored((await tx.get(ref)).data());
    if (planId === null || planId === DEFAULT_PLAN_ID) {
      // Ending a paid plan returns the agent to Discovery; there is nothing to store for Discovery itself.
      if (!cover) return null;
      const ended = setCoverDates(cover, { endsAt: now.toISOString(), graceDays: 0 }, who, "Plan ended by an admin", now);
      if (!ended.ok) throw new PlanInputError(ended.error);
      // Ended means ended: an allowance while a payment clears ends with it.
      tx.set(
        ref,
        { ...ended.record, clearingUntil: null, openEnded: false, endedAt: FieldValue.serverTimestamp(), updatedBy: who, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      return `Plan: ${from} → ${DEFAULT_PLAN_ID}`;
    }
    const item: BillItem = { kind: "plan", planId, months, amountZAR: plan!.monthlyZAR === null ? null : plan!.monthlyZAR * months };
    const base: CoverRecord = cover ?? { status: "not_paid", item: null, startsAt: null, endsAt: null, graceDays: GRACE_DAYS, clearingUntil: null, history: [] };
    const paid = setBillStatus({ ...base, item }, "paid", { by: who, note: `${plan!.name} plan for ${months} ${months === 1 ? "month" : "months"}, set by an admin`, months }, now);
    if (!paid.ok) throw new PlanInputError(paid.error);
    tx.set(
      ref,
      {
        ...paid.record,
        openEnded: false,
        liveListings: plan!.liveListings === null ? liveListings : null,
        since: FieldValue.serverTimestamp(),
        updatedBy: who,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return `Plan: ${from} → ${planId}, ${months} ${months === 1 ? "month" : "months"} to ${paid.record.endsAt?.slice(0, 10)}${liveListings ? ` (${liveListings} listings)` : ""}`;
  });
  if (details === null) return planScopeFor(uid);
  await adminDb().collection("audit_logs").add({
    actorId: by.uid,
    actorEmail: by.email ?? "unknown",
    action: "agent_plan.set",
    resource: `${AGENT_PLANS}/${uid}`,
    details,
    createdAt: FieldValue.serverTimestamp(),
  });
  return planScopeFor(uid);
}
