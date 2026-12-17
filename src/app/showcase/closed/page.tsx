import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { authHref } from "@/lib/return-path";
import { isShowcase } from "@/lib/site-mode";

// What anyone without a showcase pass sees (src/proxy.ts rewrites every closed
// page here; spec docs/superpowers/specs/2026-12-17-showcase-design.md, 7.2).
// It shows no listings, names or figures. Live has no such page.

// A function, not a constant: live's 404 for this path must not carry the title.
export function generateMetadata(): Metadata {
  return isShowcase() ? { title: "Dynasty Showcase", robots: { index: false, follow: false } } : {};
}

export default async function ShowcaseClosedPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!isShowcase()) notFound();
  const { next } = await searchParams;

  return (
    <main className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="mx-auto w-full max-w-md rounded-panel border border-slate-200 bg-white/90 p-8 text-center shadow-sm dark:border-white/10 dark:bg-surface-panel/80">
        <h1 className="text-3xl font-light tracking-tight text-slate-900 dark:text-white">Dynasty Showcase</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          This is a private preview of Dynasty Estates.
        </p>
        <Link
          href={authHref(next ?? null)}
          className="pill-lg mt-6 inline-flex bg-[var(--brand)] font-bold text-[var(--ink-inverse)] hover:bg-[var(--brand-hover)]"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
