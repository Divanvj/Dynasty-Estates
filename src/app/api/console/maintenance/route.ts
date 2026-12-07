import { NextResponse } from "next/server";

import { consoleRoute } from "@/lib/server/console-auth";
import { MaintenanceError, getMaintenance, rollbackTo } from "@/lib/server/console-maintenance";
import { runNightly } from "@/lib/server/nightly";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** App Hosting builds (with which is live) and the nightly job's last run. */
export const GET = consoleRoute(async () => NextResponse.json(await getMaintenance(), { headers: { "Cache-Control": "no-store" } }));

type Action = { action: "rollback"; buildId: string } | { action: "runNightly" };

/** Roll back to an earlier build, or run the nightly jobs now. Both are recorded in the event log. */
export const POST = consoleRoute(async (request, caller) => {
  const body = (await request.json()) as Action;
  try {
    if (body?.action === "rollback") {
      if (typeof body.buildId !== "string") return NextResponse.json({ error: "buildId is required." }, { status: 400 });
      const result = await rollbackTo(body.buildId, caller);
      return NextResponse.json({ ok: true, ...result });
    }
    if (body?.action === "runNightly") {
      const result = await runNightly(caller);
      return NextResponse.json({ ok: result.ok, ms: result.ms, failures: result.failures, steps: result.steps });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    if (error instanceof MaintenanceError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
});
