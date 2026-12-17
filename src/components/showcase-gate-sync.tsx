"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { safeReturnPath } from "@/lib/return-path";

const CLOSED = "/showcase/closed";
/** Fresh passes asked for after landing back on the closed page, per page load. */
const MAX_RETRIES = 2;
/** Leaving the closed page reloads the page, so the brake on bouncing lives in sessionStorage. */
const MOVES_KEY = "dyn_showcase_moves";
const MOVES_PER_MINUTE = 3;

/** Records one move on from the closed page; false once there have been too many in the last minute. */
function mayMoveOn(now: number): boolean {
  try {
    const recent = (JSON.parse(sessionStorage.getItem(MOVES_KEY) ?? "[]") as number[]).filter((t) => now - t < 60_000);
    if (recent.length >= MOVES_PER_MINUTE) return false;
    sessionStorage.setItem(MOVES_KEY, JSON.stringify([...recent, now]));
  } catch {
    // Storage blocked: move on anyway; the server-side wall still decides.
  }
  return true;
}

type Pass = { uid: string; until: number };

/**
 * Keeps the showcase's entry pass in step with the sign-in (spec
 * docs/superpowers/specs/2026-12-17-showcase-design.md, 7.2). Mounted by the
 * root layout in showcase mode only; renders nothing.
 * - Signed in: asks /api/showcase/gate for the pass, once per account.
 * - Holding a pass on the closed page: goes on to the page asked for (`?next`).
 *   Checked whenever either changes, because sign-in often moves on before the
 *   pass arrives and the wall then sends the browser to the closed page.
 * - Back on the closed page although a pass was held (it ran out after 8
 *   hours in one tab, or another tab signed out): asks for a fresh one, at most
 *   MAX_RETRIES times, so a pass the wall keeps refusing can't loop forever.
 * - Signed out after having a pass: clears it. Only then, so a slow
 *   "signed out" on first load can't race a sign-in and wipe a fresh pass.
 * - Leaving the closed page is a full page load, at most MOVES_PER_MINUTE times a
 *   minute, so a wall that refuses fresh passes can't make the page bounce forever.
 * A refused account (403) simply stays on the closed page.
 */
export default function ShowcaseGateSync() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const asked = useRef<string | null>(null);
  const movedOnWith = useRef<number | null>(null);
  const retries = useRef(0);
  const [pass, setPass] = useState<Pass | null>(null);
  const [askAgain, setAskAgain] = useState(0);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      if (asked.current) {
        asked.current = null;
        setPass(null);
        void fetch("/api/showcase/gate", { method: "DELETE" }).catch(() => undefined);
      }
      return;
    }
    const key = `${user.uid}#${askAgain}`;
    if (asked.current === key) return;
    asked.current = key;

    let cancelled = false;
    void (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/showcase/gate", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        if (cancelled || !res.ok) return;
        const body = (await res.json()) as { expiresAt?: number };
        setPass({ uid: user.uid, until: typeof body.expiresAt === "number" ? body.expiresAt : 0 });
      } catch {
        // Offline or the server is down: the closed page stays, and a reload tries again.
        asked.current = null;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loading, askAgain]);

  useEffect(() => {
    if (!user || pathname !== CLOSED) return;
    const held = pass?.uid === user.uid ? pass : null;
    if (held && held.until > Date.now() && movedOnWith.current !== held.until) {
      movedOnWith.current = held.until;
      // The wall keeps refusing passes it was just given (a misconfigured
      // secret): stay on the closed page rather than reload forever.
      if (!mayMoveOn(Date.now())) return;
      const next = safeReturnPath(new URLSearchParams(window.location.search).get("next")) ?? "/";
      // A full page load, not router.replace: the client router keeps the
      // wall's earlier redirect for that page and would replay it from its
      // cache without asking the server, which now lets the pass through.
      window.location.replace(next === CLOSED ? "/" : next);
      return;
    }
    // A pass was held but the wall sent us back (expired, or cleared elsewhere): ask once more.
    if (held && retries.current < MAX_RETRIES) {
      retries.current += 1;
      setPass(null);
      setAskAgain((n) => n + 1);
    }
  }, [user, pass, pathname]);

  return null;
}
