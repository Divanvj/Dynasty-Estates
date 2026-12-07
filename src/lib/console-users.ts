/**
 * Console part 4b, Users: input rules for the account controls. Pure, tested
 * in CI (tests/console-part4.test.mjs).
 */

/** Roles a staff invitation may give. Agents and sellers sign up themselves. */
export const INVITE_ROLES = ["admin", "moderator", "developer"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

export const INVITE_ROLE_LABEL: Record<InviteRole, string> = {
  admin: "Admin: runs /admin (listings, agents, support)",
  moderator: "Moderator: reviews listings only",
  developer: "Developer: this console, and can use the site as any role",
};

/** A display name: 2-80 characters, no control characters. Null when unusable. */
export function cleanDisplayName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 80 ? name : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type InviteInput = { email: string; name: string; role: InviteRole };

/** Checks a staff invitation; returns the cleaned input or the reason it is refused. */
export function checkInvite(raw: { email?: unknown; name?: unknown; role?: unknown }): InviteInput | { error: string } {
  const email = typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) return { error: "Enter a valid e-mail address." };
  const name = cleanDisplayName(raw.name);
  if (!name) return { error: "Enter their name (2 to 80 characters)." };
  if (!(INVITE_ROLES as readonly string[]).includes(String(raw.role))) return { error: "Choose admin, moderator or developer." };
  return { email, name, role: raw.role as InviteRole };
}
