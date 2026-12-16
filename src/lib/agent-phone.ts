/**
 * An agent's public phone (tracker 2.2, "Call and WhatsApp for agents"), pure
 * rules with no Firebase import, so the unit tests, the server and the browser
 * share them.
 *
 * The phone on a practitioner's certificate record is private (the owner's
 * ruling, 16 Dec 2026). An agent may choose a number for buyers instead, in
 * their profile; it is kept in `agent_contact/{uid}` as `{ phone, showPhone,
 * updatedAt }`, written only by the server (PUT /api/account/phone) and read
 * by the server for listings and the agent directory (server/agent-phone.ts).
 *
 * Numbers are stored as +27 and nine digits. Accepted: landlines (010 to 058,
 * and 087 office lines) and mobiles (06x, 07x, 081 to 084). Refused: toll-free
 * (080), shared-cost (086) and premium (09x) numbers, which aren't a person.
 */

export type SaPhone = { e164: string; kind: "mobile" | "landline" };

/** The stored form: +27 and nine digits. */
export const SA_PHONE_PATTERN = "^[+]27([1-7][0-9]|8[1-47])[0-9]{7}$";
const STORED = new RegExp(SA_PHONE_PATTERN);
const MOBILE = /^\+27([67][0-9]|8[1-4])/;

/** A South African mobile or landline as typed (082 123 4567, +27 82 123 4567, 0027…, +27 (0)82…), or null. */
export function parseSaPhone(input: unknown): SaPhone | null {
  if (typeof input !== "string") return null;
  const compact = input.replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(compact)) return null;
  let national: string;
  if (compact.startsWith("+27")) national = compact.slice(3);
  else if (compact.startsWith("0027")) national = compact.slice(4);
  else if (compact.startsWith("27") && compact.length === 11) national = compact.slice(2);
  else if (compact.startsWith("0") && compact.length === 10) national = compact.slice(1);
  else return null;
  // "+27 (0)82 …": the trunk 0 written after the country code.
  if (national.length === 10 && national.startsWith("0")) national = national.slice(1);
  const e164 = `+27${national}`;
  if (!STORED.test(e164)) return null;
  return { e164, kind: MOBILE.test(e164) ? "mobile" : "landline" };
}

/** As South Africans write it: 082 123 4567. */
export function formatSaPhone(e164: string): string {
  const national = `0${e164.replace(/^\+27/, "")}`;
  return `${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
}

/** The settings field's message, or "" when the number is fine. */
export function phoneFieldError(input: string): string {
  if (!input.trim()) return "Enter the number buyers should call.";
  return parseSaPhone(input) ? "" : "Enter a South African mobile or landline number, such as 082 123 4567 or 011 123 4567.";
}

/** What PUT /api/account/phone may store, or why not. A number can be kept while hidden; showing one needs one. */
export function contactUpdate(body: unknown): { phone: string; showPhone: boolean } | { error: string } {
  const { phone, showPhone } = (body && typeof body === "object" ? body : {}) as { phone?: unknown; showPhone?: unknown };
  if (typeof showPhone !== "boolean" || typeof phone !== "string") return { error: "Send a phone number and whether to show it." };
  if (!phone.trim() && !showPhone) return { phone: "", showPhone };
  const message = phoneFieldError(phone);
  if (message) return { error: message };
  return { phone: (parseSaPhone(phone) as SaPhone).e164, showPhone };
}

/** The number buyers may see from an `agent_contact` record: only a valid one the agent turned on. */
export function shownPhone(record: Record<string, unknown> | null | undefined): string | null {
  if (!record || record.showPhone !== true || typeof record.phone !== "string") return null;
  return STORED.test(record.phone) ? record.phone : null;
}

export function isMobile(e164: string): boolean {
  return MOBILE.test(e164);
}

export function telHref(e164: string): string {
  return `tel:${e164}`;
}

/** A wa.me link (digits only, no +), with an opening message if given; null for a landline. */
export function whatsappHref(e164: string, message?: string): string | null {
  if (!isMobile(e164)) return null;
  const link = `https://wa.me/${e164.slice(1)}`;
  return message ? `${link}?text=${encodeURIComponent(message)}` : link;
}
