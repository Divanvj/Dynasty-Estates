import { NextResponse } from "next/server";

import { consoleRoute } from "@/lib/server/console-auth";
import { getForms } from "@/lib/server/console-forms";

export const dynamic = "force-dynamic";

/** Enquiries & Forms: counts, stages and timings only, no message text or contact details. */
export const GET = consoleRoute(async () => NextResponse.json(await getForms(), { headers: { "Cache-Control": "no-store" } }));
