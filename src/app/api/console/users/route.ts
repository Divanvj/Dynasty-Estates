import { NextResponse } from "next/server";

import { accountRole, claimsForRole, isDeveloperAccount } from "@/lib/server/claims";
import { consoleRoute, recordConsoleEvent } from "@/lib/server/console-auth";
import { ASSIGNABLE_ROLES, getUsers, type AssignableRole } from "@/lib/server/console-data";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { resetOutcomeText, sendPasswordReset } from "@/lib/server/password-reset";
import { PlanInputError } from "@/lib/server/agent-plans";
import { setPlanAndPublish } from "@/lib/server/payments";
import { UserActionError, confirmEmail, inviteStaff, setDisplayName, userDetail } from "@/lib/server/console-users";
import { DeletionError, deleteAccount } from "@/lib/server/account-deletion";

export const dynamic = "force-dynamic";

/** Every account, or with ?uid= one account's activity, plan and practitioner status (console part 4b). */
export const GET = consoleRoute(async (request) => {
  const uid = new URL(request.url).searchParams.get("uid");
  if (!uid) return NextResponse.json({ users: await getUsers() });
  try {
    return NextResponse.json(await userDetail(uid), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof UserActionError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
});

/** Invites a staff member (admin, moderator or developer): creates the account and e-mails a password link. */
export const POST = consoleRoute(async (request, caller) => {
  const body = (await request.json().catch(() => null)) as { email?: unknown; name?: unknown; role?: unknown } | null;
  try {
    return NextResponse.json({ ok: true, note: await inviteStaff(body ?? {}, caller) });
  } catch (error) {
    if (error instanceof UserActionError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
});

type Action =
  | { action: "setRole"; uid: string; role: AssignableRole }
  | { action: "revokeSessions"; uid: string }
  | { action: "setDisabled"; uid: string; disabled: boolean }
  | { action: "sendPasswordReset"; uid: string }
  | { action: "setDisplayName"; uid: string; name: string }
  | { action: "confirmEmail"; uid: string }
  | { action: "setPlan"; uid: string; planId: string | null; liveListings?: number | null; months?: number }
  | { action: "deleteAccount"; uid: string; confirm: string }
  | { action: "removeTwoStep"; uid: string };

export const PATCH = consoleRoute(async (request, caller) => {
  const body = (await request.json()) as Action;
  if (!body?.uid || typeof body.uid !== "string") {
    return NextResponse.json({ error: "uid is required." }, { status: 400 });
  }
  // Locking yourself out of the console is never what was meant.
  if (body.uid === caller.uid && !["revokeSessions", "sendPasswordReset", "setDisplayName"].includes(body.action)) {
    return NextResponse.json(
      { error: "You cannot change your own role or disable your own account here." },
      { status: 400 },
    );
  }

  // Console part 4b: name, e-mail confirmation and an agent's plan.
  try {
    if (body.action === "setDisplayName") return NextResponse.json({ ok: true, note: await setDisplayName(body.uid, body.name, caller) });
    if (body.action === "confirmEmail") return NextResponse.json({ ok: true, note: await confirmEmail(body.uid, caller) });
    if (body.action === "deleteAccount") {
      const done = await deleteAccount(body.uid, body.confirm, caller);
      return NextResponse.json({
        ok: true,
        deleted: true,
        note: `Account deleted. ${done.listingsWithdrawn} listing(s) withdrawn; ${done.recordsAnonymised} record(s) kept without personal details.`,
      });
    }
    if (body.action === "setPlan") {
      const plan = await setPlanAndPublish(body.uid, body.planId, typeof body.liveListings === "number" ? body.liveListings : null, typeof body.months === "number" ? body.months : 1, caller);
      await recordConsoleEvent(caller, "users.setPlan", `Set an agent's plan to ${plan.kind === "plan" ? plan.name : "none"}`, { uid: body.uid, planId: body.planId });
      return NextResponse.json({ ok: true, note: plan.kind === "plan" ? `Plan: ${plan.name}.` : "Plan saved." });
    }
  } catch (error) {
    if (error instanceof UserActionError || error instanceof DeletionError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof PlanInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }

  const target = await adminAuth().getUser(body.uid);
  const label = target.email ?? target.phoneNumber ?? target.uid;
  // A developer testing as another role is still a developer here.
  const currentRole = accountRole(target.customClaims);
  const targetIsDeveloper = isDeveloperAccount(target.customClaims);

  if (body.action === "setRole") {
    if (!ASSIGNABLE_ROLES.includes(body.role)) {
      return NextResponse.json({ error: "Unknown role." }, { status: 400 });
    }
    // Only a developer may hand out or take away the developer role.
    if ((body.role === "developer" || targetIsDeveloper) && caller.role !== "developer") {
      return NextResponse.json({ error: "Only a developer can grant or remove the developer role." }, { status: 403 });
    }
    await adminAuth().setCustomUserClaims(target.uid, claimsForRole(target.customClaims, body.role));
    // Sign the account out everywhere, so the change applies at once: an ID
    // token keeps its old role claim for up to an hour, and a demoted admin
    // could otherwise use that hour to promote another account (audit S9).
    await adminAuth().revokeRefreshTokens(target.uid);
    // The profile role is a display mirror of the claim; keep them agreeing.
    await adminDb()
      .doc(`users/${target.uid}`)
      .set({ role: body.role, updatedAt: new Date().toISOString() }, { merge: true });
    await recordConsoleEvent(caller, "users.setRole", `Changed ${label} from ${currentRole ?? "no role"} to ${body.role}`, {
      uid: target.uid,
      from: currentRole,
      to: body.role,
    });
    return NextResponse.json({
      ok: true,
      note: "That account was signed out everywhere; the new role applies when it next signs in.",
    });
  }

  if (body.action === "revokeSessions") {
    await adminAuth().revokeRefreshTokens(target.uid);
    await recordConsoleEvent(caller, "users.revokeSessions", `Signed ${label} out everywhere`, { uid: target.uid });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "setDisabled") {
    if (targetIsDeveloper && caller.role !== "developer") {
      return NextResponse.json({ error: "Only a developer can disable a developer account." }, { status: 403 });
    }
    await adminAuth().updateUser(target.uid, { disabled: body.disabled === true });
    if (body.disabled) await adminAuth().revokeRefreshTokens(target.uid);
    await recordConsoleEvent(
      caller,
      body.disabled ? "users.disable" : "users.enable",
      `${body.disabled ? "Disabled" : "Re-enabled"} ${label}`,
      { uid: target.uid },
    );
    return NextResponse.json({ ok: true });
  }

  if (body.action === "sendPasswordReset") {
    const outcome = await sendPasswordReset(target.uid);
    const text = resetOutcomeText(outcome);
    if (outcome.status === "sent") {
      await recordConsoleEvent(caller, "users.passwordReset", `Sent a password reset e-mail to ${label}`, { uid: target.uid });
      return NextResponse.json({ ok: true, note: text });
    }
    // Nothing was sent, so nothing to record; the reason goes back to the page.
    return NextResponse.json({ error: text }, { status: outcome.status === "failed" ? 502 : 409 });
  }

  if (body.action === "removeTwoStep") {
    // For a lost phone. Your own app is removed in /console/security, where
    // Firebase checks it is really you.
    if ((target.multiFactor?.enrolledFactors?.length ?? 0) === 0) {
      return NextResponse.json({ error: "That account has no authenticator app." }, { status: 409 });
    }
    await adminAuth().updateUser(target.uid, { multiFactor: { enrolledFactors: null } });
    await adminAuth().revokeRefreshTokens(target.uid);
    await recordConsoleEvent(caller, "users.removeTwoStep", `Removed the authenticator app from ${label} and signed it out everywhere`, { uid: target.uid });
    return NextResponse.json({ ok: true, note: "Removed, and the account was signed out everywhere. It can set up a new app at /auth/two-step." });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
});
