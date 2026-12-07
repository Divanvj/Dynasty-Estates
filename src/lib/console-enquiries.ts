import type { AgentPlan } from "./pricing";

/**
 * Console part 4a, Enquiries: the rules behind the controls. Pure, tested in
 * CI (tests/console-part4.test.mjs); the server (src/lib/server/console-enquiries.ts)
 * and the page share them.
 */

export type EnquiryType = "enquiry" | "application" | "support" | "package" | "agent";

/** Listing enquiry stages (as INQUIRY_STAGES in lib/seller-inquiries.ts, which loads the browser SDK). */
export const ENQUIRY_STAGES = ["new", "contacted", "viewing", "offer", "won", "lost"] as const;
export type EnquiryStage = (typeof ENQUIRY_STAGES)[number];

/** Tenancy application statuses the console may set (the owner's four, plus withdrawn). */
export const APPLICATION_STATUSES = ["submitted", "vetting", "approved", "declined", "withdrawn"] as const;

/** Support and package requests. */
export const SUPPORT_STATUSES = ["new", "in_progress", "closed"] as const;

/** A package request's billing, kept on the console's own record of it. */
export const BILLING_STEPS = ["requested", "invoiced", "paid"] as const;
export type BillingStep = (typeof BILLING_STEPS)[number];

export const NUDGE_GAP_MS = 24 * 60 * 60 * 1000;
export const NOTE_MAX = 1000;
export const REPLY_MAX = 4000;

/**
 * The fields a stage change writes on a listing enquiry: the same rule as the
 * owner's own change (lib/seller-inquiries.ts setInquiryStage): leaving "new"
 * the first time records the first reply.
 */
export function stagePatch(
  current: { status: string; firstRespondedAt: number | null },
  stage: EnquiryStage,
  now: number,
): { status: EnquiryStage; updatedAt: number; firstRespondedAt?: number } {
  const firstReply = current.status === "new" && stage !== "new" && !current.firstRespondedAt;
  return { status: stage, updatedAt: now, ...(firstReply ? { firstRespondedAt: now } : {}) };
}

/** "•••••••••1234": a South African ID number is never shown in full in the console. */
export function maskIdNumber(id: unknown): string | null {
  if (typeof id !== "string") return null;
  const digits = id.replace(/\s/g, "");
  if (digits.length < 5) return "•".repeat(digits.length);
  return `${"•".repeat(digits.length - 4)}${digits.slice(-4)}`;
}

/** Whether the listing's owner may be reminded again about this enquiry (once a day at most). */
export function nudgeAllowed(lastNudgedAt: number | null, now: number): boolean {
  return lastNudgedAt === null || now - lastNudgedAt >= NUDGE_GAP_MS;
}

/**
 * The agent plan a package request asks for, from its summary line
 * ("Package request: Agent plan Team · 25 live listings · …"), or null for a
 * private listing package or an unknown plan.
 */
export function requestedPlanId(message: unknown, plans: readonly AgentPlan[]): string | null {
  if (typeof message !== "string") return null;
  const m = /Agent plan ([^·\n]+?)\s*(?:·|$)/i.exec(message);
  if (!m) return null;
  const name = m[1].trim().toLowerCase();
  return plans.find((p) => p.name.toLowerCase() === name)?.id ?? null;
}

export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n/g, "\n").trim();
  if (!text || text.length > max) return null;
  return text;
}
