import { NextResponse } from "next/server";

import { liveCountFor, planScopeFor } from "@/lib/server/agent-plans";
import { AdminUnavailableError, adminApp, adminAuth } from "@/lib/server/firebase-admin";

export const dynamic = "force-dynamic";

/**
 * The caller's own plan and how many of its listings are live (tracker 2.15),
 * for the agent dashboard. GET with `Authorization: Bearer <ID token>`.
 */
export async function GET(request: Request) {
  if (!adminApp()) return NextResponse.json({ error: "The server isn't connected to Firebase." }, { status: 503 });
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return NextResponse.json({ error: "Sign in to see your plan." }, { status: 401 });
  let uid: string;
  try {
    uid = (await adminAuth().verifyIdToken(token, true)).uid;
  } catch (error) {
    if (error instanceof AdminUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 });
    return NextResponse.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  }
  const plan = await planScopeFor(uid);
  return NextResponse.json(
    { plan, live: plan.kind === "plan" ? await liveCountFor(uid, plan) : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
