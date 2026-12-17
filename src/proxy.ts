import { NextResponse, type NextRequest } from "next/server";

import { GATE_COOKIE, gateDecision, gatePathIsOpen } from "@/lib/showcase-gate";
import { SHOWCASE_NO_STORE, siteModeOf } from "@/lib/site-mode";

/**
 * The private showcase's wall (spec docs/superpowers/specs/2026-12-17-showcase-design.md,
 * 7.2). On live (NEXT_PUBLIC_SITE_MODE unset) every request passes straight
 * through. In the showcase, a request without a valid pass (lib/showcase-gate.ts)
 * is sent to the closed page, or gets a 401 for an API call. Paths the closed page and
 * sign-in need stay open (gatePathIsOpen), so there is no matcher: a matcher
 * can't depend on the mode.
 */
export function proxy(request: NextRequest) {
  const mode = siteModeOf({ NEXT_PUBLIC_SITE_MODE: process.env.NEXT_PUBLIC_SITE_MODE });
  if (mode === "live") return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  const decision = gateDecision({
    mode,
    pathname,
    cookie: request.cookies.get(GATE_COOKIE)?.value,
    now: Date.now(),
    secret: process.env.SHOWCASE_GATE_SECRET ?? "",
  });
  if (decision === "pass") {
    if (gatePathIsOpen(pathname)) return NextResponse.next();
    // Let through to a pass holder: private, so the CDN in front of App
    // Hosting (whose cache ignores the cookie) never hands this page to the
    // next visitor without one. Next keeps a Cache-Control already set here
    // rather than adding its own ISR header (send-payload.js).
    const response = NextResponse.next();
    response.headers.set("Cache-Control", SHOWCASE_NO_STORE);
    return response;
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Showcase is private." }, { status: 401, headers: { "X-Robots-Tag": "noindex, nofollow" } });
  }
  // A redirect, not a rewrite: with a rewrite the server renders the closed
  // page while the browser's address names another, and every component that
  // reads the path (the phone navigation, for one) hydrates differently. The
  // page asked for rides along as ?next, and sign-in returns there.
  const closed = new URL("/showcase/closed", request.url);
  closed.searchParams.set("next", `${pathname}${search}`);
  const response = NextResponse.redirect(closed, 307);
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
