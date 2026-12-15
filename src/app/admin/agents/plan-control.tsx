"use client";

import type { User } from "firebase/auth";
import { useCallback, useEffect, useId, useState } from "react";

import { errorBoxClass, primaryButtonClass } from "@/components/dashboard-ui";
import type { PlanScope } from "@/lib/agent-plans";
import { PLAN_MONTHS } from "@/lib/payments";

/*
  An agent's plan (tracker 2.15): which plan is in force, how many listings are
  live against it, and a control to change it once the invoice is paid.
  A listing approved beyond the plan waits for room and goes live by itself
  once there is room (lister console A3).
*/

export type PlanRow = { uid: string; plan: PlanScope; live: number | null };
export type PlanOption = { id: string; name: string; liveListings: number | null };
export type PlansData = { rows: PlanRow[]; plans: PlanOption[] };

export function usePlans(user: User | null) {
  const [data, setData] = useState<PlansData | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    if (!user) return;
    try {
      const response = await fetch("/api/admin/agent-plans", { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (!response.ok) throw new Error(String(response.status));
      setData((await response.json()) as PlansData);
      setError(false);
    } catch {
      setError(true);
    }
  }, [user]);
  useEffect(() => {
    // Loading on mount is the point of this hook.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  return { data, error, reload: load };
}

export function planSummary(row: PlanRow | undefined): string {
  if (!row) return "Loading plan…";
  const p = row.plan;
  if (p.kind !== "plan") return p.kind === "unlimited" ? "No plan limit (staff account)" : "No plan";
  const of = p.limit === null ? "no limit" : `${row.live ?? 0} of ${p.limit} live`;
  return `${p.name}${p.scope === "agency" ? " (agency plan)" : ""} · ${of}`;
}

export function PlanControl({ user, uid, row, plans, onSaved }: { user: User; uid: string; row: PlanRow | undefined; plans: PlanOption[]; onSaved: () => void }) {
  const current = row?.plan.kind === "plan" && row.plan.scope === "own" ? row.plan.planId : "discovery";
  const [planId, setPlanId] = useState(current);
  const [custom, setCustom] = useState("");
  const [months, setMonths] = useState<number>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const selectId = useId();
  const monthsId = useId();
  const chosen = plans.find((p) => p.id === planId);
  const needsNumber = chosen?.liveListings === null;
  const paidPlan = planId !== "discovery";
  const full = row?.plan.kind === "plan" && row.plan.limit !== null && (row.live ?? 0) >= row.plan.limit;

  async function save() {
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const response = await fetch("/api/admin/agent-plans", {
        method: "POST",
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ uid, planId, liveListings: needsNumber && custom ? Number(custom) : null, months }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The plan wasn't saved. Try again.");
      setSaved(paidPlan ? `Saved: ${chosen?.name ?? planId}, ${months} ${months === 1 ? "month" : "months"}.` : `Saved: ${chosen?.name ?? planId}.`);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The plan wasn't saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 border-t border-[var(--dash-line)] pt-3">
      <p className="text-slate-700 dark:text-slate-300">
        <span className="text-xs text-slate-600 dark:text-slate-400">Plan</span>{" "}
        <span className={`font-semibold ${full ? "text-[var(--dash-down)]" : "text-slate-900 dark:text-white"}`}>{planSummary(row)}</span>
        {full ? <span className="text-[var(--dash-down)]"> · full: approved listings wait for room</span> : null}
      </p>
      {row?.plan.kind === "plan" && row.plan.scope === "agency" ? (
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Shares the agency principal&rsquo;s plan. Set a plan here only if this agent pays separately.</p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label htmlFor={selectId} className="sr-only">Plan</label>
        <select
          id={selectId}
          value={planId}
          onChange={(e) => setPlanId(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-surface-ink dark:text-white"
        >
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.liveListings === null ? "agreed number" : `${p.liveListings} live`})
            </option>
          ))}
        </select>
        {needsNumber ? (
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Listings agreed"
            aria-label="Live listings agreed in the contract"
            className="min-h-10 w-40 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-surface-ink dark:text-white"
          />
        ) : null}
        {paidPlan ? (
          <>
            <label htmlFor={monthsId} className="sr-only">Months paid for</label>
            <select
              id={monthsId}
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-surface-ink dark:text-white"
            >
              {PLAN_MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? "month" : "months"}
                </option>
              ))}
            </select>
          </>
        ) : null}
        <button type="button" disabled={busy || (planId === current && !paidPlan)} onClick={() => void save()} className={primaryButtonClass}>
          {busy ? "Saving…" : planId === current && paidPlan ? "Add months" : "Set plan"}
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
        Set a paid plan once its invoice is paid. More months of the plan in force run on from its end. Discovery is free and needs no invoice.
      </p>
      {error ? <p role="alert" className={`mt-2 ${errorBoxClass}`}>{error}</p> : null}
      {saved ? <p role="status" className="mt-2 text-sm text-[var(--dash-d1)]">{saved}</p> : null}
    </div>
  );
}
