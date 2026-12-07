import { NextResponse } from "next/server";

import { consoleRoute, recordConsoleEvent } from "@/lib/server/console-auth";
import { readTwoStepSwitch, twoStepCoverage, writeTwoStepSwitch } from "@/lib/server/two-step";

export const dynamic = "force-dynamic";

/** The "require two-step sign-in" switch and which staff and developer accounts have two-step. */
export const GET = consoleRoute(async (_request, caller) => {
  const [setting, coverage] = await Promise.all([readTwoStepSwitch(true), twoStepCoverage()]);
  return NextResponse.json({ setting, coverage, you: { secondFactor: caller.secondFactor } }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Turns the switch on or off. On only from a session that itself signed in
 * with an authenticator code: that proves two-step works for at least the
 * person turning it on, so they cannot lock themselves out by mistake.
 */
export const PUT = consoleRoute(async (request, caller) => {
  const body = (await request.json()) as { requireTwoStep?: unknown };
  if (typeof body.requireTwoStep !== "boolean") return NextResponse.json({ error: "requireTwoStep must be true or false." }, { status: 400 });
  if (body.requireTwoStep && !caller.secondFactor) {
    return NextResponse.json(
      { error: "Sign in with your authenticator code first: two-step can only be required from a session that used it." },
      { status: 409 },
    );
  }
  const before = await readTwoStepSwitch(true);
  if (before.requireTwoStep === body.requireTwoStep) return NextResponse.json({ setting: before });
  const coverage = await twoStepCoverage();
  const missing = coverage.filter((c) => !c.twoStep).length;
  const setting = await writeTwoStepSwitch(body.requireTwoStep, caller.email ?? caller.uid);
  await recordConsoleEvent(
    caller,
    "security.twoStep",
    body.requireTwoStep
      ? `Two-step sign-in is now required for the console and /admin (${missing} staff or developer account${missing === 1 ? "" : "s"} still without it)`
      : "Two-step sign-in is no longer required",
    { requireTwoStep: body.requireTwoStep, missing },
  );
  return NextResponse.json({ setting });
});
