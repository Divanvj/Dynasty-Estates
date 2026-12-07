"use client";

import Link from "next/link";
import { use, useState } from "react";

import { ConsoleRequestError, consoleJson, dateTime, shortSha, timeAgo, useConsole, useConsoleData } from "../_lib/console-client";
import type { MaintenanceData } from "../_lib/types";
import { AlertIcon } from "../_components/console-icons";
import { Button, Empty, ErrorNotice, PageHeader, Panel, Pill, RefreshButton, Segmented, SkeletonRows, StateBadge, cx } from "../_components/ui";
import { SiteSwitches } from "./site-switches";
import { Tools } from "./tools";

/*
  Maintenance (console design, part 3): site switches, one-off tools, App
  Hosting builds with roll-back, and the nightly jobs with "Run now". Every
  action asks first and is recorded in the event log.
*/

type Tab = "switches" | "tools" | "deploys" | "nightly";
const TABS: Array<{ value: Tab; label: string }> = [
  { value: "switches", label: "Site switches" },
  { value: "tools", label: "Tools" },
  { value: "deploys", label: "Deploys & roll-back" },
  { value: "nightly", label: "Nightly jobs" },
];

export default function MaintenancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = use(searchParams);
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.value === params.tab) ? (params.tab as Tab) : "switches");
  return (
    <>
      <PageHeader
        title="Maintenance"
        description="Keep the site running: switch features and the notice banner, run one-off tools, roll the live site back to an earlier build, and run the nightly jobs by hand."
      />
      <div className="mb-6 max-w-full overflow-x-auto">
        <Segmented label="Section" value={tab} onChange={setTab} options={TABS} />
      </div>
      {tab === "switches" ? <SiteSwitches /> : tab === "tools" ? <Tools /> : <Releases tab={tab} />}
    </>
  );
}

function Releases({ tab }: { tab: "deploys" | "nightly" }) {
  const { data, error, loading, refresh, loadedAt } = useConsoleData<MaintenanceData>("/api/console/maintenance");
  return (
    <>
      <div className="mb-4 flex justify-end">
        <RefreshButton onClick={refresh} loading={loading} loadedAt={loadedAt} />
      </div>
      {error && !data ? <ErrorNotice error={error} onRetry={refresh} /> : null}
      {!data ? loading ? <SkeletonRows rows={6} /> : null : tab === "deploys" ? <Deploys data={data} onDone={refresh} /> : <Nightly data={data} onDone={refresh} />}
    </>
  );
}

const BUILD_STATE: Record<string, { label: string; tone: "good" | "bad" | "warn" | "neutral" }> = {
  READY: { label: "Ready", tone: "good" },
  FAILED: { label: "Failed", tone: "bad" },
  BUILDING: { label: "Building", tone: "warn" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

function Deploys({ data, onDone }: { data: MaintenanceData; onDone: () => void }) {
  const { user } = useConsole();
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { appHosting } = data;

  async function rollback(buildId: string) {
    setBusy(true);
    setError(null);
    try {
      const body = await consoleJson<{ rolloutId: string; build: { sha: string | null } }>(user, "/api/console/maintenance", {
        method: "POST",
        body: JSON.stringify({ action: "rollback", buildId }),
      });
      setNotice(`Roll-back started (${body.rolloutId}). App Hosting switches the live site over in a minute or two; refresh to follow it.`);
      setAsking(null);
      onDone();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(false);
    }
  }

  if (!appHosting.connected) {
    return (
      <Empty title="App Hosting could not be read">
        {appHosting.error} The server&apos;s account needs the Firebase App Hosting Viewer role to list builds.
      </Empty>
    );
  }

  return (
    <Panel
      title="App Hosting builds"
      description="Each push to main builds and goes live by itself. If a release breaks the site, put an earlier build back live here. The next push to main replaces it again, so fix the problem on main as well."
    >
      {error ? (
        <div className="mb-3">
          <ErrorNotice error={error} />
        </div>
      ) : null}
      {notice ? <p className="mb-3 rounded-lg border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-3 py-2 text-xs text-[var(--aurora-good)]">{notice}</p> : null}
      {appHosting.pending ? (
        <p className="mb-3 flex items-center gap-2 rounded-lg border border-[rgba(255,196,107,0.3)] bg-[rgba(255,196,107,0.08)] px-3 py-2 text-xs text-[var(--aurora-warn)]">
          <AlertIcon className="h-3.5 w-3.5" /> A deploy is in progress ({appHosting.pending.state.toLowerCase().replace(/_/g, " ")}). Roll-back is paused until it finishes.
        </p>
      ) : null}
      {appHosting.builds.length === 0 ? (
        <Empty title="No builds yet" />
      ) : (
        <ul className="divide-y divide-white/[0.05]">
          {appHosting.builds.map((b) => {
            const state = BUILD_STATE[b.state] ?? { label: b.state.toLowerCase(), tone: "neutral" as const };
            const canRollBack = b.state === "READY" && !b.live && !appHosting.pending;
            return (
              <li key={b.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-xs">
                    <code className="font-mono text-[var(--ink)]">{b.sha ? shortSha(b.sha) : b.id}</code>
                    <Pill tone={state.tone}>{state.label}</Pill>
                    {b.live ? <Pill tone="brand">Live now</Pill> : null}
                  </p>
                  <p className="mt-1 truncate text-xs text-[var(--ink-muted)]" title={b.message ?? undefined}>
                    {b.message ?? "No commit message"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--ink-subtle)]" title={dateTime(b.createdAt)}>
                    Built {timeAgo(b.createdAt)} · {b.id}
                  </p>
                </div>
                <div className="shrink-0">
                  {asking === b.id ? (
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <p className="max-w-[300px] text-xs text-[var(--ink-muted)] sm:text-right">
                        Put this build back live for every visitor? Anything released after it disappears from the live site until the next push to main.
                      </p>
                      <div className="flex gap-2">
                        <Button variant="danger" loading={busy} onClick={() => void rollback(b.id)}>
                          Roll back
                        </Button>
                        <Button variant="ghost" onClick={() => setAsking(null)} disabled={busy}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : canRollBack ? (
                    <Button onClick={() => setAsking(b.id)}>Roll back to this</Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-[var(--ink-subtle)]">
        Commits and CI for each build are on <Link href="/console/deploys" className="text-[var(--brand)] hover:underline">Deploys</Link>.
      </p>
    </Panel>
  );
}

function Nightly({ data, onDone }: { data: MaintenanceData; onDone: () => void }) {
  const { user } = useConsole();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  // The time when this section opened: render stays pure (react-hooks/purity).
  const [now] = useState(() => Date.now());
  const run = data.nightly;
  const ageHours = run ? (now - Date.parse(run.lastRunAt)) / 3_600_000 : null;

  async function runNow() {
    setBusy(true);
    setError(null);
    try {
      await consoleJson(user, "/api/console/maintenance", { method: "POST", body: JSON.stringify({ action: "runNightly" }) });
      setAsking(false);
      onDone();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      <Panel
        title="Nightly jobs"
        description="Every night at 02:00 SAST: health check, data integrity scan, clean-ups, and the alert and reminder e-mails. A step that fails raises an issue in the Resolution Center and e-mails the alert address."
        actions={
          asking ? null : (
            <Button variant="primary" onClick={() => setAsking(true)} disabled={busy}>
              Run now
            </Button>
          )
        }
      >
        {asking ? (
          <div className="mb-4 rounded-xl border border-[rgba(255,196,107,0.3)] bg-[rgba(255,196,107,0.07)] p-4">
            <p className="text-xs leading-relaxed text-[var(--ink)]">
              Run every nightly job now? It sends whatever saved-search alerts, price-drop alerts and reminders are due, the same e-mails
              tonight&apos;s run would send (each is sent once: tonight&apos;s run will not repeat them).
              {new Date(now + 2 * 3_600_000).getUTCDay() === 1 ? " Today is Monday, so the weekly listing reports go out too if they have not yet." : ""} It takes up to a minute.
            </p>
            <div className="mt-3 flex gap-2">
              <Button variant="primary" loading={busy} onClick={() => void runNow()}>
                Run the nightly jobs
              </Button>
              <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
        {error ? (
          <div className="mb-3">
            <ErrorNotice error={error} />
          </div>
        ) : null}
        {!data.cronSet ? (
          <p className="mb-3 flex items-center gap-2 text-xs text-[var(--aurora-warn)]">
            <AlertIcon className="h-3.5 w-3.5" /> CRON_SECRET is not set on this server, so the scheduler cannot start the nightly jobs. Run now still works.
          </p>
        ) : null}
        {!run ? (
          <Empty title="No run recorded yet" />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
              <StateBadge state={run.ok ? "ok" : "error"} label={run.ok ? "Last run passed" : "Last run had problems"} />
              <span className={cx(ageHours !== null && ageHours > 26 ? "text-[var(--aurora-warn)]" : "text-[var(--ink-subtle)]")} title={dateTime(run.lastRunAt)}>
                {timeAgo(run.lastRunAt)}
                {run.byHand ? ` · run by hand by ${run.byHand}` : " · scheduled"}
                {ageHours !== null && ageHours > 26 ? " · more than a day ago: check the scheduler" : ""}
              </span>
            </div>
            {run.steps?.length ? (
              <ul className="divide-y divide-white/[0.05]">
                {run.steps.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start gap-3 py-2.5 text-xs">
                    <StateBadge state={s.ok ? "ok" : "error"} label={s.ok ? "Passed" : "Failed"} />
                    <span className="min-w-[12rem] font-semibold text-[var(--ink)]">{s.label}</span>
                    <span className="min-w-0 flex-1 break-words text-[var(--ink-subtle)]">{s.summary}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--ink-subtle)]">
                {run.summary}. Step-by-step results are kept from the next run on; earlier runs are in the{" "}
                <Link href="/console/events" className="text-[var(--brand)] hover:underline">
                  event log
                </Link>
                .
              </p>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
