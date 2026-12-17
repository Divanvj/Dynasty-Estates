"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { useAuth } from "@/components/auth-provider";
import { safeReturnPath } from "@/lib/return-path";

/**
 * Keeps the showcase's entry pass in step with the sign-in (spec
 * docs/superpowers/specs/2026-12-17-showcase-design.md, 7.2). Mounted by the
 * root layout in showcase mode only; renders nothing.
 * - Signed in: asks /api/showcase/gate for the pass, once per account. If that
 *   happens on the closed page, it goes on to the page asked for (`?next`).
 * - Signed out after having a pass: clears it. Only then, so a slow
 *   "signed out" on first load can't race a sign-in and wipe a fresh pass.
 * A refused account (403) simply stays on the closed page.
 */
export default function ShowcaseGateSync() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const passFor = useRef<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      if (passFor.current) {
        passFor.current = null;
        void fetch("/api/showcase/gate", { method: "DELETE" }).catch(() => undefined);
      }
      return;
    }
    if (passFor.current === user.uid) return;
    passFor.current = user.uid;

    let cancelled = false;
    void (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/showcase/gate", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        if (cancelled || !res.ok) return;
        if (window.location.pathname === "/showcase/closed") {
          const next = safeReturnPath(new URLSearchParams(window.location.search).get("next")) ?? "/";
          router.replace(next);
        }
      } catch {
        // Offline or the server is down: the closed page stays, and a reload tries again.
        passFor.current = null;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loading, router]);

  return null;
}
