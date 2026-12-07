// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { TWO_STEP_REQUIRED_MESSAGE, twoStepSatisfied } from "@/lib/two-step";

import { AdminUnavailableError, adminAuth } from "./firebase-admin";
import { readTwoStepSwitch } from "./two-step";

/**
 * While "require two-step sign-in" is on (/console/security), admin and
 * moderator API calls need a session that signed in with an authenticator
 * code. They set it up at /auth/two-step.
 */
async function requireTwoStepIfOn(decoded: { firebase?: { sign_in_second_factor?: unknown } }) {
  const { requireTwoStep } = await readTwoStepSwitch();
  if (!twoStepSatisfied(decoded, requireTwoStep)) {
    throw new AdminAuthError(`${TWO_STEP_REQUIRED_MESSAGE} Set it up at /auth/two-step.`, 403);
  }
}

/**
 * Who may call an /api/admin route: an account whose `role` claim is "admin",
 * exactly what firestore.rules' isAdmin() checks. A developer account testing
 * as admin carries role "admin" too, so it passes, as it does in the rules.
 * Kept apart from console-auth.ts: the developer console is a separate area.
 */
export type AdminCaller = { uid: string; email: string | null };

export class AdminAuthError extends Error {
  constructor(
    message: string,
    public status: 401 | 403,
  ) {
    super(message);
  }
}

export async function requireAdminCaller(request: Request): Promise<AdminCaller> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new AdminAuthError("Sign in as an admin to do this.", 401);
  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (error instanceof AdminUnavailableError) throw error;
    throw new AdminAuthError("Your session has expired. Sign in again.", 401);
  }
  if (decoded.role !== "admin") throw new AdminAuthError("Only an admin can do this.", 403);
  await requireTwoStepIfOn(decoded);
  return { uid: decoded.uid, email: decoded.email ?? null };
}

/**
 * Who may review listings (/admin/moderation and its routes): an admin or a
 * moderator (item 1.3, decision 2). A moderator gets nothing else that an
 * admin has.
 */
export type ModeratorCaller = AdminCaller & { role: "admin" | "moderator" };

export async function requireModeratorCaller(request: Request): Promise<ModeratorCaller> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new AdminAuthError("Sign in as an admin or moderator to do this.", 401);
  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (error instanceof AdminUnavailableError) throw error;
    throw new AdminAuthError("Your session has expired. Sign in again.", 401);
  }
  if (decoded.role !== "admin" && decoded.role !== "moderator") {
    throw new AdminAuthError("Only an admin or moderator can do this.", 403);
  }
  await requireTwoStepIfOn(decoded);
  return { uid: decoded.uid, email: decoded.email ?? null, role: decoded.role };
}
