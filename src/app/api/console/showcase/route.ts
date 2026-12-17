import { NextResponse } from "next/server";

import { isShowcase } from "@/lib/site-mode";
import { consoleRoute, recordConsoleEvent } from "@/lib/server/console-auth";
import { buildInfo } from "@/lib/server/platform-checks";
import { readShowcaseSwitch, writeShowcaseSwitch } from "@/lib/server/showcase";

/**
 * The Showcase switch (spec docs/superpowers/specs/2026-12-17-showcase-design.md,
 * 7.3), developers only, in the private showcase only: live answers 404 before
 * any sign-in check. GET also compares this build with live's, so the owner can
 * see the showcase is up to date before a demo.
 */
export const dynamic = "force-dynamic";

const LIVE_BUILD_URL = "https://dynastyestates.co.za/api/platform/build";

async function liveSha(): Promise<string | null> {
  try {
    const res = await fetch(LIVE_BUILD_URL, { signal: AbortSignal.timeout(3000), cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { sha?: unknown };
    return typeof body.sha === "string" ? body.sha : null;
  } catch {
    return null;
  }
}

async function state() {
  const [sw, live] = await Promise.all([readShowcaseSwitch(), liveSha()]);
  const here = buildInfo().sha;
  return { ...sw, build: { here: here === "unknown" ? null : here, live } };
}

const get = consoleRoute(async () => NextResponse.json(await state()));

const put = consoleRoute(async (request, caller) => {
  const body = (await request.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof body?.on !== "boolean") return NextResponse.json({ error: "Send { on: true } or { on: false }." }, { status: 400 });
  await writeShowcaseSwitch(body.on, caller.email ?? caller.uid);
  await recordConsoleEvent(caller, "showcase.switch", `Showcase Mode ${body.on ? "on" : "off"}`, { on: body.on });
  return NextResponse.json(await state());
});

const notFound = () => new NextResponse(null, { status: 404 });

export async function GET(request: Request) {
  return isShowcase() ? get(request) : notFound();
}

export async function PUT(request: Request) {
  return isShowcase() ? put(request) : notFound();
}
