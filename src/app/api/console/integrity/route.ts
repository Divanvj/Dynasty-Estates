import { NextResponse } from "next/server";

import { consoleRoute, recordConsoleEvent } from "@/lib/server/console-auth";
import { runIntegrityScan } from "@/lib/server/console-data";
import { raiseIntegrityIssues } from "@/lib/server/console-issues";

export const dynamic = "force-dynamic";

/** Read-only scan; it changes no data. Problems it finds become issues in the Resolution Center. */
export const POST = consoleRoute(async (_request, caller) => {
  const result = await runIntegrityScan();
  const problems = result.findings.filter((f) => f.severity !== "info").reduce((n, f) => n + f.items.length, 0);
  await recordConsoleEvent(caller, "integrity.scan", `Ran a data integrity scan: ${problems} problem(s)`, {
    problems,
    checks: result.findings.map((f) => `${f.check}:${f.items.length}`),
  });
  await raiseIntegrityIssues(result.findings, Date.parse(result.ranAt) || Date.now());
  return NextResponse.json(result);
});
