import { NextResponse } from "next/server";

import { consoleRoute } from "@/lib/server/console-auth";
import { IssueInputError, createManualIssue, issueSummary, listIssues, updateIssue, type IssuePatch } from "@/lib/server/console-issues";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** The Resolution Center list (synced first), or with ?summary=1 just the bell's counts. */
export const GET = consoleRoute(async (request, caller) => {
  if (new URL(request.url).searchParams.get("summary") === "1") {
    return NextResponse.json(await issueSummary(caller.uid), NO_STORE);
  }
  return NextResponse.json(await listIssues(), NO_STORE);
});

/** Opens an issue by hand. */
export const POST = consoleRoute(async (request, caller) => {
  try {
    const issue = await createManualIssue((await request.json()) as Record<string, unknown>, caller);
    return NextResponse.json({ issue });
  } catch (error) {
    if (error instanceof IssueInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
});

/** Status, assignee, severity or a note. Every change goes to the issue's history and the event log. */
export const PATCH = consoleRoute(async (request, caller) => {
  const body = (await request.json()) as { id?: unknown } & IssuePatch;
  if (typeof body.id !== "string") return NextResponse.json({ error: "id is required." }, { status: 400 });
  try {
    const issue = await updateIssue(body.id, { status: body.status, assignee: body.assignee, severity: body.severity, note: body.note }, caller);
    return NextResponse.json({ issue });
  } catch (error) {
    if (error instanceof IssueInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
});
