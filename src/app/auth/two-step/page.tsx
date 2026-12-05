"use client";

import Link from "next/link";

import { useAuth } from "@/components/auth-provider";
import { TwoStepSetup } from "@/components/two-step-setup";

/**
 * Two-step sign-in for any signed-in account (console design part 3). Admins
 * and moderators set it up here; developers can also use /console/security.
 * When two-step is required, /admin's server routes refuse sessions without it.
 */
export default function TwoStepPage() {
  const { user, loading } = useAuth();
  return (
    <main className="min-h-screen bg-[#dfeaf0] px-4 py-10 text-slate-900 dark:bg-[var(--background)] dark:text-white">
      <div className="mx-auto max-w-2xl rounded-panel border border-white/45 bg-white/60 p-6 shadow-[0_20px_45px_rgba(15,23,42,0.08)] backdrop-blur-xl md:p-8 dark:border-white/10 dark:bg-surface-panel/90">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-600 dark:text-slate-400">Your account</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em]">Two-step sign-in</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Protect your account with a code from an authenticator app as well as your password. Required for staff when the developers turn it on.
        </p>
        <div className="mt-6">
          {loading ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">Loading…</p>
          ) : user ? (
            <TwoStepSetup user={user} variant="site" />
          ) : (
            <p className="text-sm">
              {/* No ?next= here: return paths never point back into /auth (lib/return-path.ts). */}
              <Link href="/auth/login" className="font-semibold underline">
                Sign in
              </Link>
              , then come back to this page to set up two-step sign-in.
            </p>
          )}
        </div>
        <p className="mt-6 text-xs text-slate-600 dark:text-slate-400">
          Lost your phone? Ask a Dynasty Estates developer to remove two-step from your account, then set it up again.
        </p>
      </div>
    </main>
  );
}
