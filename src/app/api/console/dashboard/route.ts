import { NextResponse } from "next/server";

import { consoleRoute } from "@/lib/server/console-auth";
import { getDashboard } from "@/lib/server/console-dashboard";

export const dynamic = "force-dynamic";

/** The dashboard's People & Enquiries and Listings rows. Counts only, no contact details. */
export const GET = consoleRoute(async () =>
  NextResponse.json(await getDashboard(), { headers: { "Cache-Control": "no-store" } }),
);
