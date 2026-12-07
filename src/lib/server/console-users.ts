// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { checkInvite, cleanDisplayName } from "@/lib/console-users";
import { SITE_URL } from "@/lib/site-url";

import { liveCountFor, planScopeFor } from "./agent-plans";
import { accountRole, claimsForRole } from "./claims";
import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import { adminAuth, adminDb } from "./firebase-admin";
import { sendMail } from "./mail";
import { staffInviteEmail } from "./mail-templates";

/*
  Console part 4b, Users (design 2026-12-07-console-management-design.md): one
  account's activity and the controls that change it. Every change is
  recorded in console_events.
*/

export class UserActionError extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 409 | 502 = 400,
  ) {
    super(message);
  }
}

const count = async (collection: string, field: string, uid: string) =>
  (await adminDb().collection(collection).where(field, "==", uid).count().get()).data().count;

/** One account: activity counts, plan and practitioner status. Read once per drawer. */
export async function userDetail(uid: string) {
  if (!/^[A-Za-z0-9]{1,128}$/.test(uid)) throw new UserActionError("That account was not found.", 404);
  const user = await adminAuth().getUser(uid).catch(() => null);
  if (!user) throw new UserActionError("That account was not found.", 404);

  const [listings, enquiriesSent, enquiriesReceived, applicationsSent, applicationsReceived, support, savedSearches, practitioner, plan] = await Promise.all([
    adminDb().collection("properties").where("ownerId", "==", uid).select("status", "title", "slug").get(),
    count("inquiries", "userId", uid),
    count("inquiries", "ownerId", uid),
    count("applications", "applicantId", uid),
    count("applications", "ownerId", uid),
    count("support_requests", "userId", uid),
    count("saved_searches", "userId", uid),
    adminDb().doc(`practitioners/${uid}`).get(),
    planScopeFor(uid).catch(() => null),
  ]);

  const byStatus: Record<string, number> = {};
  for (const d of listings.docs) {
    const s = String(d.get("status") ?? "Draft");
    byStatus[s] = (byStatus[s] ?? 0) + 1;
  }

  return {
    uid,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    emailVerified: user.emailVerified,
    role: accountRole(user.customClaims),
    providers: user.providerData.map((p) => p.providerId),
    listings: {
      total: listings.size,
      byStatus,
      recent: listings.docs.slice(0, 8).map((d) => ({ id: d.id, title: String(d.get("title") ?? "Untitled"), status: String(d.get("status") ?? "Draft"), slug: (d.get("slug") as string | undefined) ?? null })),
    },
    enquiriesSent,
    enquiriesReceived,
    applicationsSent,
    applicationsReceived,
    support,
    savedSearches,
    practitioner: practitioner.exists ? { status: String(practitioner.get("status") ?? "pending"), agency: (practitioner.get("agencyName") as string | undefined) ?? null } : null,
    plan: plan?.kind === "plan" ? { ...plan, live: await liveCountFor(uid, plan).catch(() => null) } : plan ? { kind: plan.kind } : null,
  };
}

export async function setDisplayName(uid: string, raw: unknown, caller: ConsoleCaller): Promise<string> {
  const name = cleanDisplayName(raw);
  if (!name) throw new UserActionError("Enter a name of 2 to 80 characters.");
  const user = await adminAuth().getUser(uid);
  await adminAuth().updateUser(uid, { displayName: name });
  await adminDb().doc(`users/${uid}`).set({ displayName: name, updatedAt: new Date().toISOString() }, { merge: true });
  await recordConsoleEvent(caller, "users.rename", `Changed the name on ${user.email ?? uid}`, { uid });
  return `Name changed to ${name}.`;
}

export async function confirmEmail(uid: string, caller: ConsoleCaller): Promise<string> {
  const user = await adminAuth().getUser(uid);
  if (!user.email) throw new UserActionError("This account has no e-mail address.", 409);
  if (user.emailVerified) throw new UserActionError("That e-mail address is already confirmed.", 409);
  await adminAuth().updateUser(uid, { emailVerified: true });
  await recordConsoleEvent(caller, "users.confirmEmail", `Marked ${user.email} as confirmed by hand`, { uid });
  return "E-mail marked as confirmed.";
}

/**
 * Invites a staff member: creates the account (no password), gives it the
 * role, and e-mails a link to choose a password. Agents and sellers sign up
 * themselves, so only admin, moderator and developer can be invited.
 */
export async function inviteStaff(raw: { email?: unknown; name?: unknown; role?: unknown }, caller: ConsoleCaller): Promise<string> {
  const input = checkInvite(raw);
  if ("error" in input) throw new UserActionError(input.error);
  const existing = await adminAuth().getUserByEmail(input.email).catch(() => null);
  if (existing) throw new UserActionError("An account with that e-mail address already exists. Change its role in the list instead.", 409);

  const user = await adminAuth().createUser({ email: input.email, displayName: input.name, emailVerified: false });
  await adminAuth().setCustomUserClaims(user.uid, claimsForRole({}, input.role));
  const now = new Date().toISOString();
  await adminDb().doc(`users/${user.uid}`).set({ uid: user.uid, email: input.email, displayName: input.name, role: input.role, isVerified: false, createdAt: now, updatedAt: now });

  let link: string;
  try {
    link = await adminAuth().generatePasswordResetLink(input.email, { url: `${SITE_URL}/auth/login` });
  } catch {
    link = await adminAuth().generatePasswordResetLink(input.email);
  }
  const mail = staffInviteEmail({ name: input.name, role: input.role, invitedBy: caller.email ?? "the Dynasty Estates team", link });
  const result = await sendMail({ kind: "staff_invite", to: { email: input.email, name: input.name }, ref: `users/${user.uid}`, ...mail });
  await recordConsoleEvent(caller, "users.invite", `Invited ${input.email} as ${input.role}${result.status === "sent" ? "" : " (e-mail not sent)"}`, { uid: user.uid, role: input.role });
  if (result.status !== "sent") {
    throw new UserActionError(
      `The account was created, but the invitation e-mail was not sent (${result.status === "skipped" ? result.reason : result.error}). Use "Reset password" on it to send a link.`,
      502,
    );
  }
  return `Invited ${input.email} as ${input.role}. They choose a password from the e-mail.`;
}
