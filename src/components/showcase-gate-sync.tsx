"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { safeReturnPath } from "@/lib/return-path";

const CLOSED = "/showcase/closed";

/**
 * Keeps the showcase's entry pass in step with the sign-in (spec
 * docs/superpowers/specs/2026-12-17-showcase-design.md, 7.2). Mounted by the
 * root layout in showcase mode only; renders nothing.
 * - Signed in: asks /api/showcase/gate for the pass, once per account.
 * - Holding a pass on the closed page: goes on to the page asked for (`?next`).
 *   Checked whenever either changes, because sign-in often moves on before the
 *   pass arrives and the wall then sends the browser to the closed page.
 * - Signed out after having a pass: clears it. Only then, so a slow
 *   "signed out" on first load can't race a sign-in and wipe a fresh pass.
 * A refused account (403) simply stays on the closed page.
 */
export default function ShowcaseGateSync() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const asked = useRef<string | null>(null);
  const [passFor, setPassFor] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      if (asked.current) {
        asked.current = null;
        setPassFor(null);
        void fetch("/api/showcase/gate", { method: "DELETE" }).catch(() => undefined);
      }
      return;
    }
    if (asked.current === user.uid) return;
    asked.current = user.uid;
    setPassFor(null);

    let cancelled = false;
    void (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/showcase/gate", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        if (!cancelled && res.ok) setPassFor(user.uid);
      } catch {
        // Offline or the server is down: the closed page stays, and a reload tries again.
        asked.current = null;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loading]);

  useEffect(() => {
    if (!user || passFor !== user.uid || pathname !== CLOSED) return;
    const next = safeReturnPath(new URLSearchParams(window.location.search).get("next")) ?? "/";
    router.replace(next === CLOSED ? "/" : next);
  }, [user, passFor, pathname, router]);

  return null;
}
