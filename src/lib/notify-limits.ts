/**
 * Limits on the e-mails a person's own action makes the site send (audit item
 * 2.8: enquiries, tenancy applications, agency invitations). Pure, so it is
 * tested in CI (tests/notify-limits.test.mjs); lib/server/notify.ts applies it.
 *
 * The forms stay open to everyone: an enquiry or application is always saved
 * and shows in the owner's inbox. What is limited is the e-mail it triggers,
 * so a throwaway account cannot use the site to send mail to strangers.
 */

/** E-mails one sender's enquiries and applications may trigger per SAST day. */
export const NOTIFY_DAILY_CAP = 20;
/** Invitation e-mails one agency principal may send per SAST day. */
export const INVITE_DAILY_CAP = 20;
/** The same invitation address is not e-mailed again within this window. */
export const INVITE_RESEND_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The claims on a verified ID token that say who the sender is. */
export type SenderClaims = {
  email?: string;
  email_verified?: boolean;
  phone_number?: string;
  developer?: unknown;
};

/**
 * Whether this account may make the site e-mail someone: a confirmed e-mail
 * address, a phone number confirmed by SMS, or a developer account (skipped by
 * the verification e-mail, S1-6, and used to test these flows).
 */
export function isVerifiedSender(claims: SenderClaims): boolean {
  if (claims.email_verified === true) return true;
  if (typeof claims.phone_number === "string" && claims.phone_number.length > 0) return true;
  return claims.developer === true;
}

/**
 * Whether alerts a person signed up for (saved searches, price drops) may be
 * e-mailed to their account's address: only once they have confirmed it, so
 * an account opened with a stranger's address cannot e-mail the stranger
 * every night. Developer accounts are exempt, as above.
 */
export function isVerifiedRecipient(user: { email?: string; emailVerified: boolean; customClaims?: Record<string, unknown> }): boolean {
  if (!user.email) return false;
  return user.emailVerified || user.customClaims?.developer === true;
}

/** The day in South Africa (UTC+2, no daylight saving) as YYYYMMDD. */
export function sastDayKey(at: Date): string {
  return new Date(at.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
}

export type DailyQuota = { day: string; count: number };

/**
 * Counts one more send against today's quota. `stored` is whatever was saved
 * last (any shape); the result says whether this send may go and what to save.
 */
export function nextQuota(stored: unknown, today: string, cap: number): { allowed: boolean; quota: DailyQuota } {
  const s = stored as Partial<DailyQuota> | null;
  const count = s && s.day === today && typeof s.count === "number" && Number.isFinite(s.count) ? s.count : 0;
  if (count >= cap) return { allowed: false, quota: { day: today, count } };
  return { allowed: true, quota: { day: today, count: count + 1 } };
}

/** Whether an address last e-mailed at `lastSentMs` (or never) may be e-mailed again now. */
export function resendAllowed(lastSentMs: number | null, nowMs: number, windowMs = INVITE_RESEND_WINDOW_MS): boolean {
  return lastSentMs === null || nowMs - lastSentMs > windowMs;
}
