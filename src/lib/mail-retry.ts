/**
 * Which failed e-mails can be resent from /console/email (console part 4d).
 * Pure (no Firebase): used by lib/server/mail.ts and the console page, tested in CI.
 *
 * A failed e-mail is kept whole for MAIL_RETRY_DAYS so a developer can send it
 * again once the cause (a provider outage, a full quota) is gone. E-mails that
 * carry a one-time link are never kept: the link may have expired or been
 * used, a copy of it should not sit in the database, and the person can ask
 * for a new one (confirm e-mail, password reset, staff invitation). Test
 * e-mails are simply sent again.
 */

export const MAIL_RETRY_DAYS = 14;

export const NOT_RESENT = ["verify_email", "password_reset", "staff_invite", "test"] as const;

export function mayResend(kind: string): boolean {
  return !(NOT_RESENT as readonly string[]).includes(kind);
}

/** True once a failure logged at `atIso` is older than MAIL_RETRY_DAYS (its copy is gone, or about to be). */
export function resendExpired(atIso: string, nowMs: number): boolean {
  const at = Date.parse(atIso);
  return !Number.isFinite(at) || nowMs - at > MAIL_RETRY_DAYS * 86_400_000;
}
