import { createHmac, timingSafeEqual } from "node:crypto";

import type { SiteMode } from "./site-mode";

/**
 * The showcase's entry pass (spec docs/superpowers/specs/2026-12-17-showcase-design.md,
 * 7.2). The private showcase closes every page behind this cookie; src/proxy.ts
 * checks it on each request and /api/showcase/gate issues it after checking the
 * account. Pure apart from node:crypto, so tests/showcase-gate.test.mjs runs it
 * with plain node.
 *
 * The value is `<uid>.<kind>.<expiresAt>.<signature>`, signed with HMAC-SHA256
 * under SHOWCASE_GATE_SECRET. A missing or short secret keeps everything closed.
 */
export const GATE_COOKIE = "dyn_showcase";
export const GATE_TTL_MS = 8 * 60 * 60 * 1000;
/** Shortest SHOWCASE_GATE_SECRET accepted; anything shorter keeps the showcase closed. */
export const GATE_SECRET_MIN = 32;

/** Who the pass was issued to: a developer account, or one of the showcase cast. */
export type GateKind = "developer" | "persona";

const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function signGate(p: { uid: string; kind: GateKind; expiresAt: number }, secret: string): string {
  const payload = `${p.uid}.${p.kind}.${p.expiresAt}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyGate(value: string | undefined, now: number, secret: string): { uid: string; kind: GateKind } | null {
  if (!value || secret.length < GATE_SECRET_MIN) return null;
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const [uid, kind, expires, signature] = parts;
  if (!uid || (kind !== "developer" && kind !== "persona") || !/^\d+$/.test(expires)) return null;
  const expected = Buffer.from(sign(`${uid}.${kind}.${expires}`, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (Number(expires) <= now) return null;
  return { uid, kind };
}

const OPEN_EXACT = new Set(["/favicon.ico", "/icon.png", "/robots.txt", "/api/showcase/gate", "/api/platform/build", "/api/platform/status"]);
const OPEN_TREES = ["/showcase/closed", "/auth", "/api/cron", "/api/telemetry", "/_next"];
const ASSET = /\.(png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf|css|js|map|webmanifest|txt)$/i;

/**
 * Paths that stay open without a pass: what the closed page and sign-in need
 * to load (the maintenance banner's /api/platform/status included), the build
 * check, and the scheduler's nightly call (which carries its own CRON_SECRET).
 * Files from public/ are open too, but only real ones: a file at the top of
 * public/, or under public/hero/, with an image, font or script extension. A
 * page address whose last part merely looks like a file ("/to-rent/western-cape/cape.town",
 * which the area pages read as Cape Town) stays closed.
 */
export function gatePathIsOpen(pathname: string): boolean {
  if (OPEN_EXACT.has(pathname)) return true;
  if (OPEN_TREES.some((root) => pathname === root || pathname.startsWith(`${root}/`))) return true;
  if (!ASSET.test(pathname)) return false;
  const segments = pathname.split("/").filter(Boolean);
  return segments.length === 1 || (segments.length === 2 && segments[0] === "hero");
}

export function gateDecision(input: {
  mode: SiteMode;
  pathname: string;
  cookie?: string;
  now: number;
  secret: string;
}): "pass" | "closed" {
  if (input.mode !== "showcase") return "pass";
  if (gatePathIsOpen(input.pathname)) return "pass";
  return verifyGate(input.cookie, input.now, input.secret) ? "pass" : "closed";
}
