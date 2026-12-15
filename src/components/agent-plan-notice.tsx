"use client";

import type { User } from "firebase/auth";
import Link from "next/link";
import { useEffect, useState } from "react";

import { attentionBoxClass, linkClass } from "@/components/dashboard-ui";
import type { PlanScope } from "@/lib/agent-plans";

/**
 * The agent's plan on their dashboard (tracker 2.15): which plan is in force
 * and how many of its live listings are used, with a note when it is full:
 * an approved listing then waits for room (lister console A3).
 */
export function AgentPlanNotice({ user }: { user: User | null }) {
  const [data, setData] = useState<{ plan: PlanScope; live: number | null } | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/account/plan", { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
        if (response.ok && !cancelled) setData(await response.json());
      } catch {
        // The plan line is a convenience; the dashboard works without it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!data || data.plan.kind !== "plan") return null;
  const { plan, live } = data;
  const used = live ?? 0;
  const full = plan.limit !== null && used >= plan.limit;
  const text =
    plan.limit === null
      ? `${used} live listings`
      : `${used} of ${plan.limit} live listings used`;

  return (
    <p role="status" className={`mb-4 ${full ? attentionBoxClass : "rounded-control border border-[var(--dash-line)] bg-[var(--dash-card)] p-3.5 text-sm text-slate-800 dark:text-slate-200"}`}>
      Your plan: <strong>{plan.name}</strong>
      {plan.scope === "agency" ? " (your agency's plan)" : ""} · {text}.{" "}
      {full ? "Listings approved now wait, and go live by themselves once there's room: pause, withdraw or mark one sold or let, or move to a bigger plan. " : ""}
      <Link href="/pricing?for=agents" className={linkClass}>
        See plans
      </Link>
    </p>
  );
}
