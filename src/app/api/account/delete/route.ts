import { NextResponse } from "next/server";

import { DeletionError, deleteOwnAccount } from "@/lib/server/account-deletion";
import { AdminUnavailableError, adminApp, adminAuth } from "@/lib/server/firebase-admin";
import { allowRequest } from "@/lib/server/telemetry";

export const dynamic = "force-dynamic";

const UNAVAILABLE = "Deleting accounts isn't available right now. Try again later.";

/**
 * POST `{ confirm }` with `Authorization: Bearer <ID token>`: "Delete my
 * account" (tracker 2.5, decision 15). The person types their e-mail address
 * to confirm and must have signed in within the last five minutes; the work
 * and every other check are in src/lib/server/account-deletion.ts. Revoked
 * sessions are refused, and five tries an hour per account.
 */
export async function POST(request: Request) {
  if (!adminApp()) return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return NextResponse.json({ error: "Sign in to delete your account." }, { status: 401 });

  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (error instanceof AdminUnavailableError) return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
    return NextResponse.json({ error: "Your session has expired. Sign in again.", code: "reauth" }, { status: 401 });
  }

  if (!allowRequest(`account-delete:${decoded.uid}`, 5, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Wait an hour, then try again." }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
  try {
    const summary = await deleteOwnAccount(decoded, body?.confirm);
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    if (error instanceof DeletionError) {
      return NextResponse.json({ error: error.message, ...(error.code ? { code: error.code } : {}) }, { status: error.status });
    }
    console.error("[account/delete]", error);
    return NextResponse.json(
      { error: "Your account couldn't be deleted completely. Try again; if it keeps failing, e-mail info@dynastyestates.co.za." },
      { status: 500 },
    );
  }
}
