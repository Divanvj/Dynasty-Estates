import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { adminApp } from "@/lib/server/firebase-admin";
import { runNightly } from "@/lib/server/nightly";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The nightly jobs, run at 00:00 UTC = 02:00 SAST by Cloud Scheduler job
 * `dynasty-nightly` on Firebase App Hosting. The jobs themselves are in
 * src/lib/server/nightly.ts, shared with "Run now" in /console/maintenance.
 *
 * The scheduler sends `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET set
 * in the project the route refuses every call: the scan is read-heavy and
 * must not be something anyone on the internet can trigger.
 */

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16) {
    return NextResponse.json({ error: "CRON_SECRET is not set (16 characters or more), so the nightly jobs are off." }, { status: 503 });
  }
  if (!authorised(request)) return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  if (!adminApp()) return NextResponse.json({ error: "Firebase Admin is not configured." }, { status: 503 });

  const { ok, ms, failures, report } = await runNightly();
  return NextResponse.json({ ok, ms, failures, ...report }, { status: ok ? 200 : 500 });
}
