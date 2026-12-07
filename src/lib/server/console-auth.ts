// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { NextResponse } from "next/server";

import { consoleRoleFor } from "@/lib/console-access";
import { TWO_STEP_REQUIRED_MESSAGE, twoStepSatisfied } from "@/lib/two-step";

import { testingAs } from "./claims";
import { AdminUnavailableError, adminAuth, adminDb } from "./firebase-admin";
import { readTwoStepSwitch } from "./two-step";

/**
 * Who may call a /api/console route: developer accounts only (design
 * 2026-12-04, tracker 3.9). Admins and moderators work in /admin. The claim is
 * the authority (consoleRoleFor in lib/console-access.ts, tested in CI); the
 * client-side `accountCan("console")` only hides the link.
 */
export const CONSOLE_ROLES = ["developer"] as const;
export type ConsoleRole = (typeof CONSOLE_ROLES)[number];

export type ConsoleCaller = {
  uid: string;
  email: string | null;
  /** The account's real console role. A developer stays "developer" while testing as another role. */
  role: ConsoleRole;
  /** The role a developer account is currently testing as, or null. */
  testingAs: string | null;
  /** This session signed in with an authenticator code. */
  secondFactor: boolean;
  /** Two-step is required and this session lacks it (only routes that allow that see such a caller). */
  twoStepMissing: boolean;
};

export class ConsoleAuthError extends Error {
  constructor(
    message: string,
    public status: 401 | 403,
    public twoStep = false,
  ) {
    super(message);
  }
}

/**
 * `allowWithoutTwoStep`: only /api/console/me, so a developer without two-step
 * can still reach the set-up screen while the switch is on.
 */
export async function requireConsoleCaller(request: Request, { allowWithoutTwoStep = false } = {}): Promise<ConsoleCaller> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new ConsoleAuthError("Sign in to use the console.", 401);

  let decoded;
  try {
    // checkRevoked: a revoked or disabled account loses the console at once,
    // not when its hour-long ID token happens to expire.
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (error instanceof AdminUnavailableError) throw error;
    throw new ConsoleAuthError("Your session has expired. Sign in again.", 401);
  }

  // A developer keeps the console while testing as any other role (see
  // src/lib/server/claims.ts), so it can always switch back.
  if (consoleRoleFor(decoded as { role?: unknown; developer?: unknown }) !== "developer") {
    throw new ConsoleAuthError("The developer console is for developer accounts. Admins and moderators use /admin.", 403);
  }
  const { requireTwoStep } = await readTwoStepSwitch();
  const secondFactor = twoStepSatisfied(decoded, true);
  const twoStepMissing = !twoStepSatisfied(decoded, requireTwoStep);
  if (twoStepMissing && !allowWithoutTwoStep) throw new ConsoleAuthError(TWO_STEP_REQUIRED_MESSAGE, 403, true);
  return { uid: decoded.uid, email: decoded.email ?? null, role: "developer", testingAs: testingAs(decoded), secondFactor, twoStepMissing };
}

/** Records a privileged console action. Every write the console makes calls this. */
export async function recordConsoleEvent(
  caller: ConsoleCaller | null,
  action: string,
  summary: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  await adminDb()
    .collection("console_events")
    .add({
      actorId: caller?.uid ?? "system",
      actorEmail: caller?.email ?? null,
      actorRole: caller?.role ?? "system",
      action,
      summary,
      details,
      createdAt: new Date(),
    });
}

/**
 * Wraps a console handler: authenticates, then turns the known failures into
 * JSON the console can show, so a missing key reads as "not connected" rather
 * than a stack trace.
 */
export function consoleRoute(
  handler: (request: Request, caller: ConsoleCaller) => Promise<Response>,
  options: { allowWithoutTwoStep?: boolean } = {},
) {
  return async (request: Request) => {
    try {
      const caller = await requireConsoleCaller(request, options);
      return await handler(request, caller);
    } catch (error) {
      if (error instanceof ConsoleAuthError) {
        return NextResponse.json({ error: error.message, ...(error.twoStep ? { twoStep: true } : {}) }, { status: error.status });
      }
      if (error instanceof AdminUnavailableError) {
        return NextResponse.json({ error: error.message, notConnected: true }, { status: 503 });
      }
      // The details go to the server log, not the response (audit item 2.12):
      // an unexpected error's message can carry internal paths, queries or
      // provider responses.
      console.error("[console]", error instanceof Error ? (error.stack ?? error.message) : error);
      return NextResponse.json(
        { error: "The console request failed on the server. The details are in the App Hosting logs (Firebase console → App Hosting → Logs)." },
        { status: 500 },
      );
    }
  };
}
