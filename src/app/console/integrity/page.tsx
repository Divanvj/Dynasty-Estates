"use client";

import { useState } from "react";

import { INTEGRITY_FIX, MAX_FIX_ITEMS, isFixableCheck, type FixableCheck } from "@/lib/integrity-fixes";

import { ConsoleRequestError, consoleJson, dateTime, useConsole } from "../_lib/console-client";
import type { IntegrityResult } from "../_lib/types";
import { ScanIcon } from "../_components/console-icons";
import { Button, Empty, ErrorNotice, PageHeader, Pill, StateBadge } from "../_components/ui";

export default function IntegrityPage() {
  const { user } = useConsole();
  const [result, setResult] = useState<IntegrityResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  // The finding whose fix is waiting for "Yes, fix", the one running, and what the last fix did.
  const [asking, setAsking] = useState<FixableCheck | null>(null);
  const [fixing, setFixing] = useState<FixableCheck | null>(null);
  const [fixOutcome, setFixOutcome] = useState<{ check: FixableCheck; summary: string } | null>(null);
  const [fixError, setFixError] = useState<ConsoleRequestError | null>(null);

  async function fix(check: FixableCheck, ids: string[]) {
    setFixing(check);
    setFixError(null);
    setFixOutcome(null);
    try {
      const { summary } = await consoleJson<{ summary: string }>(user, "/api/console/integrity", { method: "POST", body: JSON.stringify({ fix: check, ids }) });
      setAsking(null);
      setFixOutcome({ check, summary });
      // Scan again: the page shows what is left, and fixed issues close in the Resolution Center.
      await run({ keepOutcome: true });
    } catch (err) {
      setFixError(err as ConsoleRequestError);
    } finally {
      setFixing(null);
    }
  }

  async function run({ keepOutcome = false } = {}) {
    setRunning(true);
    setError(null);
    setAsking(null);
    if (!keepOutcome) setFixOutcome(null);
    try {
      setResult(await consoleJson<IntegrityResult>(user, "/api/console/integrity", { method: "POST" }));
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setRunning(false);
    }
  }

  const problems = result?.findings.filter((f) => f.severity !== "info") ?? [];
  const notes = result?.findings.filter((f) => f.severity === "info") ?? [];

  return (
    <>
      <PageHeader
        title="Data integrity"
        description="Looks for records that point at something that no longer exists, accounts missing their profile, and role claims that disagree with profiles. The scan only reports; it also runs every night. Findings with a safe fix have a Fix button, which says what it will change and asks first."
        actions={
          <Button variant="primary" onClick={() => void run()} loading={running}>
            {running ? null : <ScanIcon className="h-4 w-4" />}
            {result ? "Scan again" : "Run scan"}
          </Button>
        }
      />

      {error ? <ErrorNotice error={error} onRetry={() => void run()} /> : null}

      {!result && !running ? (
        <Empty title="No scan yet">Run a scan to check every account, profile, listing, enquiry, application, collection and photo fingerprint.</Empty>
      ) : null}

      {result ? (
        <>
          <p className="mb-4 text-xs text-[var(--ink-subtle)] tabular-nums">
            Ran {dateTime(result.ranAt)} ·{" "}
            {Object.entries(result.scanned)
              .map(([k, v]) => `${v} ${k}`)
              .join(" · ")}
          </p>

          {fixOutcome ? (
            <p role="status" className="mb-4 rounded-2xl border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-5 py-3 text-xs text-[var(--aurora-good)]">
              {INTEGRITY_FIX[fixOutcome.check].button}: {fixOutcome.summary}. Scanned again below.
            </p>
          ) : null}

          {problems.length === 0 ? (
            <div className="mb-6 rounded-2xl border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-5 py-4 text-xs text-[var(--aurora-good)]">
              No integrity problems found.
            </div>
          ) : null}

          <div className="space-y-3">
            {[...problems, ...notes].map((finding) => (
              <section key={finding.check} className="glass glass-stroke px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--ink)]">
                    {finding.title} <span className="text-[var(--ink-subtle)] tabular-nums">({finding.items.length})</span>
                  </h2>
                  <StateBadge state={finding.severity === "error" ? "error" : finding.severity === "warning" ? "warning" : "unknown"} label={finding.severity === "info" ? "Note" : undefined} />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-subtle)]">{finding.description}</p>
                {isFixableCheck(finding.check) ? (
                  <FixControl
                    check={finding.check}
                    count={Math.min(finding.items.length, MAX_FIX_ITEMS)}
                    asking={asking === finding.check}
                    busy={fixing === finding.check}
                    disabled={running || (fixing !== null && fixing !== finding.check)}
                    error={asking === finding.check ? fixError : null}
                    onAsk={() => {
                      setFixError(null);
                      setAsking(finding.check as FixableCheck);
                    }}
                    onCancel={() => setAsking(null)}
                    onConfirm={() => void fix(finding.check as FixableCheck, finding.items.slice(0, MAX_FIX_ITEMS).map((item) => item.id))}
                  />
                ) : null}
                <ul className="mt-3 space-y-1">
                  {finding.items.slice(0, 50).map((item) => (
                    <li key={`${item.collection}-${item.id}`} className="flex flex-wrap items-center gap-2 text-xs">
                      <Pill>{item.collection}</Pill>
                      <span className="text-[var(--ink)]">{item.label}</span>
                      <span className="font-mono text-[var(--ink-subtle)]">{item.id}</span>
                    </li>
                  ))}
                  {finding.items.length > 50 ? <li className="text-xs text-[var(--ink-subtle)]">…and {finding.items.length - 50} more</li> : null}
                </ul>
              </section>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}

/** The Fix button, and once pressed the plain-words question with "Yes, fix" and "Cancel". */
function FixControl({
  check,
  count,
  asking,
  busy,
  disabled,
  error,
  onAsk,
  onCancel,
  onConfirm,
}: {
  check: FixableCheck;
  count: number;
  asking: boolean;
  busy: boolean;
  disabled: boolean;
  error: ConsoleRequestError | null;
  onAsk: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const fix = INTEGRITY_FIX[check];
  if (!asking) {
    return (
      <div className="mt-3">
        <Button onClick={onAsk} disabled={disabled}>
          Fix: {fix.button.toLowerCase()}
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
      <p className="text-xs leading-relaxed text-[var(--ink)]">{fix.question(count)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" loading={busy} onClick={onConfirm}>
          Yes, {fix.button.toLowerCase()}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      {error ? (
        <div className="mt-3">
          <ErrorNotice error={error} />
        </div>
      ) : null}
    </div>
  );
}
