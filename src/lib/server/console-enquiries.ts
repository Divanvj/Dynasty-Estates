// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import {
  APPLICATION_STATUSES,
  BILLING_STEPS,
  ENQUIRY_STAGES,
  NOTE_MAX,
  REPLY_MAX,
  SUPPORT_STATUSES,
  cleanText,
  maskIdNumber,
  nudgeAllowed,
  requestedPlanId,
  stagePatch,
  type BillingStep,
  type EnquiryStage,
  type EnquiryType,
} from "@/lib/console-enquiries";
import { agentPlans } from "@/lib/pricing";

import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import { toMillis } from "./console-data";
import { planScopeFor } from "./agent-plans";
import { billPlan, PaymentActionError } from "./console-payments";
import { adminAuth, adminDb } from "./firebase-admin";
import { sendMail, type MailResult } from "./mail";
import { enquiryNudgeEmail, supportReplyEmail } from "./mail-templates";
import { decidePractitioner } from "./practitioner-decision";

/*
  Console part 4a, Enquiries (design 2026-12-07-console-management-design.md).
  Every action goes through here with the Admin SDK and is recorded in
  console_events. Personal details (message text, names, e-mail addresses,
  phone numbers) come back only from `revealEnquiry`, which records who looked
  (owner decision, 7 Dec 2026). The console's own notes, replies, billing
  steps and nudge times live in `enquiry_notes/{type}_{id}`, which has no rule
  (server-only), so a listing's owner never sees a developer's internal note.
*/

const SOURCE: Record<EnquiryType, string> = {
  enquiry: "inquiries",
  application: "applications",
  support: "support_requests",
  package: "support_requests",
  agent: "practitioners",
};

const LABEL: Record<EnquiryType, string> = {
  enquiry: "listing enquiry",
  application: "tenancy application",
  support: "support request",
  package: "package request",
  agent: "agent application",
};

export class EnquiryActionError extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 409 | 502 = 400,
  ) {
    super(message);
  }
}

export function asType(value: unknown): EnquiryType | null {
  return typeof value === "string" && value in SOURCE ? (value as EnquiryType) : null;
}

function validId(id: unknown): string {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new EnquiryActionError("That enquiry was not found.", 404);
  return id;
}

type ConsoleRecord = {
  notes: Array<{ at: number; by: string; text: string }>;
  replies: Array<{ at: number; by: string; text: string; delivered: boolean }>;
  billing: BillingStep | null;
  lastNudgedAt: number | null;
};

const whyNot = (r: MailResult) => (r.status === "skipped" ? r.reason : r.status === "failed" ? r.error : "sent");

const notesRef = (type: EnquiryType, id: string) => adminDb().collection("enquiry_notes").doc(`${type === "package" ? "support" : type}_${id}`);

async function consoleRecord(type: EnquiryType, id: string): Promise<ConsoleRecord> {
  const d = (await notesRef(type, id).get()).data() ?? {};
  return {
    notes: Array.isArray(d.notes) ? d.notes : [],
    replies: Array.isArray(d.replies) ? d.replies : [],
    billing: BILLING_STEPS.includes(d.billing) ? d.billing : null,
    lastNudgedAt: typeof d.lastNudgedAt === "number" ? d.lastNudgedAt : null,
  };
}

async function source(type: EnquiryType, id: string) {
  const ref = adminDb().collection(SOURCE[type]).doc(validId(id));
  const snap = await ref.get();
  if (!snap.exists) throw new EnquiryActionError("That enquiry no longer exists.", 404);
  return { ref, data: snap.data()! };
}

const iso = (v: unknown) => {
  const ms = toMillis(v);
  return ms === null ? null : new Date(ms).toISOString();
};
const sast = (v: unknown) => {
  const ms = toMillis(v);
  return ms === null ? "recently" : new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "long" }).format(ms);
};

/** Everything about an enquiry except personal details. */
export async function enquiryDetail(type: EnquiryType, id: string) {
  const [{ data }, record] = await Promise.all([source(type, id), consoleRecord(type, id)]);
  const base = {
    type,
    id,
    createdAt: iso(data.createdAt ?? data.submittedAt),
    record,
    hasPrivate: true,
  };
  if (type === "enquiry") {
    return {
      ...base,
      stage: String(data.status ?? "new"),
      kind: typeof data.kind === "string" ? data.kind : "message",
      about: typeof data.propertyTitle === "string" ? data.propertyTitle : null,
      href: typeof data.propertyId === "string" ? `/property/${data.propertyId}` : null,
      firstRespondedAt: iso(data.firstRespondedAt),
      updatedAt: iso(data.updatedAt),
      ownerKnown: typeof data.ownerId === "string" && data.ownerId.length > 0,
      spam: data.spam === true,
      canNudge: typeof data.ownerId === "string" && nudgeAllowed(record.lastNudgedAt, Date.now()),
    };
  }
  if (type === "application") {
    return {
      ...base,
      stage: String(data.status ?? "submitted"),
      about: typeof data.propertyTitle === "string" ? data.propertyTitle : null,
      href: typeof data.propertyId === "string" ? `/property/${data.propertyId}` : null,
      leaseTerm: typeof data.leaseTerm === "string" ? data.leaseTerm : null,
      monthlyRentZAR: typeof data.monthlyRentZAR === "number" ? data.monthlyRentZAR : null,
      occupationDate: typeof data.occupationDate === "string" ? data.occupationDate : null,
    };
  }
  if (type === "support" || type === "package") {
    const planId = type === "package" ? requestedPlanId(data.message, agentPlans) : null;
    const currentPlan = type === "package" && typeof data.userId === "string" ? await planScopeFor(data.userId).catch(() => null) : null;
    return {
      ...base,
      stage: String(data.status ?? "new"),
      requestedPlanId: planId,
      currentPlan: currentPlan?.kind === "plan" ? `${currentPlan.name}${currentPlan.scope === "agency" ? " (agency)" : ""}` : null,
      // The package line itself names no person, so it is shown without Show.
      summary: type === "package" && typeof data.message === "string" ? data.message.split("\n")[0].slice(0, 300) : null,
    };
  }
  return {
    ...base,
    stage: String(data.status ?? "pending"),
    about: typeof data.agencyName === "string" && data.agencyName ? data.agencyName : null,
    ffcExpiry: typeof data.ffcExpiry === "string" ? data.ffcExpiry : null,
    decisionNote: typeof data.decisionNote === "string" ? data.decisionNote : null,
  };
}

/** Personal details, recorded each time (owner decision, 7 Dec 2026). */
export async function revealEnquiry(type: EnquiryType, id: string, caller: ConsoleCaller) {
  const { data } = await source(type, id);
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  let fields: Array<[string, string | null]>;
  let message: string | null = null;
  if (type === "enquiry") {
    fields = [["Name", s(data.contactName)], ["E-mail", s(data.userEmail)], ["Phone", s(data.contactPhone)]];
    message = s(data.notes);
  } else if (type === "application") {
    fields = [
      ["Name", s(data.fullName)],
      ["E-mail", s(data.email)],
      ["Phone", s(data.phone)],
      ["ID number", maskIdNumber(data.idNumber)],
      ["Employer", s(data.employer)],
      ["Net income", s(data.netIncome)],
    ];
  } else if (type === "support" || type === "package") {
    fields = [["E-mail", s(data.userEmail)]];
    message = s(data.message);
  } else {
    fields = [["Name", s(data.fullName)], ["E-mail", s(data.email)], ["Phone", s(data.phone)], ["FFC number", s(data.ffcNumber)]];
  }
  await recordConsoleEvent(caller, "privacy.reveal", `Viewed the personal details on a ${LABEL[type]}`, { type, id });
  return { fields: fields.filter(([, v]) => v !== null) as Array<[string, string]>, message };
}

export type EnquiryAction =
  | { action: "stage"; stage: string }
  | { action: "spam" }
  | { action: "nudge" }
  | { action: "note"; text: string }
  | { action: "applicationStatus"; status: string }
  | { action: "supportStatus"; status: string }
  | { action: "reply"; text: string }
  | { action: "billing"; step: string }
  | { action: "activatePlan"; planId: string; liveListings?: number | null; months?: number }
  | { action: "decideAgent"; decision: "verify" | "reject"; note?: string };

async function pushRecord(type: EnquiryType, id: string, field: "notes" | "replies", entry: object, extra: Record<string, unknown> = {}) {
  await notesRef(type, id).set({ [field]: FieldValue.arrayUnion(entry), ...extra }, { merge: true });
}

export async function actOnEnquiry(type: EnquiryType, id: string, body: EnquiryAction, caller: ConsoleCaller): Promise<string> {
  const by = caller.email ?? caller.uid;
  const now = Date.now();
  const what = LABEL[type];

  if (body.action === "note") {
    const text = cleanText(body.text, NOTE_MAX);
    if (!text) throw new EnquiryActionError(`Write a note of up to ${NOTE_MAX} characters.`);
    await source(type, id);
    await pushRecord(type, id, "notes", { at: now, by, text });
    await recordConsoleEvent(caller, "enquiries.note", `Added a note to a ${what}`, { type, id });
    return "Note added.";
  }

  if (type === "enquiry") {
    const { ref, data } = await source(type, id);
    if (body.action === "stage" || body.action === "spam") {
      const stage = (body.action === "spam" ? "lost" : body.stage) as EnquiryStage;
      if (!ENQUIRY_STAGES.includes(stage)) throw new EnquiryActionError("Unknown stage.");
      const patch = stagePatch({ status: String(data.status ?? "new"), firstRespondedAt: toMillis(data.firstRespondedAt) }, stage, now);
      await ref.update({
        status: patch.status,
        updatedAt: new Date(patch.updatedAt),
        ...(patch.firstRespondedAt ? { firstRespondedAt: new Date(patch.firstRespondedAt) } : {}),
        ...(body.action === "spam" ? { spam: true } : {}),
      });
      await recordConsoleEvent(caller, body.action === "spam" ? "enquiries.spam" : "enquiries.stage", body.action === "spam" ? "Marked a listing enquiry as spam" : `Moved a listing enquiry to ${stage}`, { type, id, stage });
      return body.action === "spam" ? "Marked as spam (stage: lost)." : `Stage: ${stage}.`;
    }
    if (body.action === "nudge") {
      const ownerId = typeof data.ownerId === "string" ? data.ownerId : null;
      if (!ownerId) throw new EnquiryActionError("This enquiry has no listing owner to remind.", 409);
      const record = await consoleRecord(type, id);
      if (!nudgeAllowed(record.lastNudgedAt, now)) throw new EnquiryActionError("The owner was already reminded in the last 24 hours.", 409);
      const owner = await adminAuth().getUser(ownerId).catch(() => null);
      if (!owner?.email) throw new EnquiryActionError("The listing's owner has no e-mail address on their account.", 409);
      const role = owner.customClaims?.role;
      const isAgent = role === "agent" || role === "admin";
      const mail = enquiryNudgeEmail({
        name: owner.displayName ?? null,
        propertyTitle: String(data.propertyTitle ?? "your listing"),
        receivedOn: sast(data.createdAt),
        portalPath: isAgent ? "/agent/enquiries" : "/seller/portal",
      });
      const result = await sendMail({ kind: "enquiry_nudge", to: { email: owner.email, name: owner.displayName ?? undefined }, ref: `inquiries/${id}`, ...mail });
      if (result.status !== "sent") throw new EnquiryActionError(`The reminder was not sent: ${whyNot(result)}.`, 502);
      await notesRef(type, id).set({ lastNudgedAt: now }, { merge: true });
      await recordConsoleEvent(caller, "enquiries.nudge", "Reminded a listing's owner about a waiting enquiry", { type, id });
      return "Reminder sent to the listing's owner.";
    }
  }

  if (type === "application" && body.action === "applicationStatus") {
    const { ref } = await source(type, id);
    if (!(APPLICATION_STATUSES as readonly string[]).includes(body.status)) throw new EnquiryActionError("Unknown status.");
    await ref.update({ status: body.status, updatedAt: new Date(now) });
    await recordConsoleEvent(caller, "enquiries.application", `Set a tenancy application to ${body.status}`, { type, id, status: body.status });
    return `Status: ${body.status}.`;
  }

  if (type === "support" || type === "package") {
    const { ref, data } = await source(type, id);
    if (body.action === "supportStatus") {
      if (!(SUPPORT_STATUSES as readonly string[]).includes(body.status)) throw new EnquiryActionError("Unknown status.");
      await ref.update({ status: body.status });
      await recordConsoleEvent(caller, "enquiries.support", `Set a ${what} to ${body.status.replace("_", " ")}`, { type, id, status: body.status });
      return `Status: ${body.status.replace("_", " ")}.`;
    }
    if (body.action === "reply") {
      const text = cleanText(body.text, REPLY_MAX);
      if (!text) throw new EnquiryActionError(`Write a reply of up to ${REPLY_MAX} characters.`);
      const email = typeof data.userEmail === "string" && data.userEmail ? data.userEmail : null;
      if (!email) throw new EnquiryActionError("This request has no e-mail address to reply to.", 409);
      const user = typeof data.userId === "string" ? await adminAuth().getUser(data.userId).catch(() => null) : null;
      const mail = supportReplyEmail({ name: user?.displayName ?? null, reply: text, receivedOn: sast(data.createdAt) });
      const result = await sendMail({ kind: "support_reply", to: { email }, ref: `support_requests/${id}`, ...mail });
      const delivered = result.status === "sent";
      await pushRecord(type, id, "replies", { at: now, by, text, delivered });
      if (delivered && data.status === "new") await ref.update({ status: "in_progress" });
      await recordConsoleEvent(caller, "enquiries.reply", `Replied to a ${what} by e-mail${delivered ? "" : " (not delivered)"}`, { type, id, delivered });
      if (!delivered) throw new EnquiryActionError(`Saved, but the e-mail was not sent: ${whyNot(result)}.`, 502);
      return "Reply sent.";
    }
    if (type === "package" && body.action === "billing") {
      if (!(BILLING_STEPS as readonly string[]).includes(body.step)) throw new EnquiryActionError("Unknown billing step.");
      await notesRef(type, id).set({ billing: body.step }, { merge: true });
      if (data.status === "new") await ref.update({ status: "in_progress" });
      await recordConsoleEvent(caller, "enquiries.billing", `Marked a package request as ${body.step}`, { type, id, step: body.step });
      return `Marked ${body.step}.`;
    }
    if (type === "package" && body.action === "activatePlan") {
      // "Bill this plan" (lister console A3): the plan goes on the agent's
      // bill; it takes effect once it is marked paid under Payments.
      const userId = typeof data.userId === "string" ? data.userId : null;
      if (!userId) throw new EnquiryActionError("This request has no account to bill a plan to.", 409);
      let line: string;
      try {
        line = await billPlan(userId, body.planId, typeof body.months === "number" ? body.months : 1, typeof body.liveListings === "number" ? body.liveListings : null, caller);
      } catch (error) {
        if (error instanceof PaymentActionError) throw new EnquiryActionError(error.message, error.status);
        throw error;
      }
      await notesRef(type, id).set({ billing: "invoiced" }, { merge: true });
      await ref.update({ status: "closed" });
      await recordConsoleEvent(caller, "enquiries.billPlan", `Billed the ${body.planId} plan from a package request`, { type, id, planId: body.planId });
      return `${line} Request closed.`;
    }
  }

  if (type === "agent" && body.action === "decideAgent") {
    const result = await decidePractitioner(id, body.decision, body.note ?? "", caller);
    await recordConsoleEvent(caller, "enquiries.agent", `${result.status === "verified" ? "Verified" : "Turned down"} an agent application`, { type, id });
    return result.status === "verified" ? `Verified${result.roleChange ? "; agent access from their next sign-in" : ""}.` : "Turned down. They see your note on their profile.";
  }

  throw new EnquiryActionError("That action doesn't apply here.");
}
