import { NextResponse } from "next/server";

import { INTEGRITY_FIX, fixIds, fixSummary, isFixableCheck } from "@/lib/integrity-fixes";
import { consoleRoute, recordConsoleEvent } from "@/lib/server/console-auth";
import { runIntegrityScan } from "@/lib/server/console-data";
import { raiseIntegrityIssues } from "@/lib/server/console-issues";
import { applyIntegrityFix } from "@/lib/server/integrity-fixes";

export const dynamic = "force-dynamic";

/**
 * No body: the read-only scan. Problems it finds become issues in the
 * Resolution Center.
 *
 * { fix, ids }: one of the safe fixes (lib/integrity-fixes.ts) for the records
 * the page listed. Each record is checked again before it is changed; the page
 * runs the scan again afterwards, which closes the issues that are gone.
 */
export const POST = consoleRoute(async (request, caller) => {
  const body = (await request.json().catch(() => ({}))) as { fix?: unknown; ids?: unknown };

  if (body.fix !== undefined) {
    if (!isFixableCheck(body.fix)) return NextResponse.json({ error: "That finding has no automatic fix." }, { status: 400 });
    const ids = fixIds(body.ids);
    if (!ids) return NextResponse.json({ error: "Name between 1 and 500 records to fix." }, { status: 400 });
    const outcome = await applyIntegrityFix(body.fix, ids);
    const summary = fixSummary(outcome);
    await recordConsoleEvent(caller, "integrity.fix", `Integrity fix "${INTEGRITY_FIX[body.fix].button}": ${summary}`, {
      check: body.fix,
      fixed: outcome.fixed,
      skipped: outcome.skipped,
      ids: ids.slice(0, 50),
    });
    return NextResponse.json({ outcome, summary });
  }

  const result = await runIntegrityScan();
  const problems = result.findings.filter((f) => f.severity !== "info").reduce((n, f) => n + f.items.length, 0);
  await recordConsoleEvent(caller, "integrity.scan", `Ran a data integrity scan: ${problems} problem(s)`, {
    problems,
    checks: result.findings.map((f) => `${f.check}:${f.items.length}`),
  });
  await raiseIntegrityIssues(result.findings, Date.parse(result.ranAt) || Date.now());
  return NextResponse.json(result);
});
