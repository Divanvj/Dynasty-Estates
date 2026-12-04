import { NextResponse } from "next/server";

import { consoleRoute } from "@/lib/server/console-auth";
import { getHealthSummary } from "@/lib/server/console-health";

export const dynamic = "force-dynamic";

/** The health strip and panels, and the bell on every console page (cached ~60 s per instance). */
export const GET = consoleRoute(async () =>
  NextResponse.json(await getHealthSummary(), { headers: { "Cache-Control": "no-store" } }),
);
