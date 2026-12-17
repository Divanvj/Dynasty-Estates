import { NextResponse } from "next/server";

import { GATE_COOKIE, GATE_TTL_MS, signGate } from "@/lib/showcase-gate";
import { isShowcase } from "@/lib/site-mode";
import { adminAuth } from "@/lib/server/firebase-admin";
import { gateFor, readShowcaseSwitch } from "@/lib/server/showcase";

/**
 * The showcase's entry pass (spec docs/superpowers/specs/2026-12-17-showcase-design.md,
 * 7.2). POST with the signed-in account's ID token: a developer, or one of the
 * cast while the Showcase switch is on, gets the signed `dyn_showcase` cookie
 * src/proxy.ts checks. DELETE (on sign-out) clears it. Live has no such route.
 */
export const dynamic = "force-dynamic";

const cookieBase = (request: Request) => ({
  httpOnly: true,
  secure: new URL(request.url).protocol === "https:",
  sameSite: "lax" as const,
  path: "/",
});

export async function POST(request: Request) {
  if (!isShowcase()) return new NextResponse(null, { status: 404 });

  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch {
    return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  }

  const kind = gateFor(decoded, (await readShowcaseSwitch()).on);
  if (!kind) return NextResponse.json({ error: "This account can't open the showcase." }, { status: 403 });

  const secret = process.env.SHOWCASE_GATE_SECRET ?? "";
  const response = NextResponse.json({ ok: true, kind });
  response.cookies.set(GATE_COOKIE, signGate({ uid: decoded.uid, kind, expiresAt: Date.now() + GATE_TTL_MS }, secret), {
    ...cookieBase(request),
    maxAge: GATE_TTL_MS / 1000,
  });
  return response;
}

export async function DELETE(request: Request) {
  if (!isShowcase()) return new NextResponse(null, { status: 404 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(GATE_COOKIE, "", { ...cookieBase(request), maxAge: 0 });
  return response;
}
