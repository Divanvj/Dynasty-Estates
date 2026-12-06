"use client";

import Link from "next/link";
import { use, useMemo, useState } from "react";

import { ACTIVE, SEVERITY_LABEL, SOURCE_LABEL, STATUS_LABEL, type IssueSeverity, type IssueSource, type IssueStatus } from "@/lib/issues";

import { ConsoleRequestError, consoleJson, dateTime, timeAgo, useConsole, useConsoleData } from "../_lib/console-client";
import type { IssueRow, IssuesResponse } from "../_lib/types";
import { AlertIcon, ChevronRightIcon, LifebuoyIcon, PlusIcon } from "../_components/console-icons";
import { Button, Empty, ErrorNotice, Facts, PageHeader, Panel, Pill, RefreshButton, Segmented, Skeleton, SkeletonRows, StatTile, cx } from "../_components/ui";
import { ErrorGroupsView } from "./error-groups";

/*
  Resolution Center (console design, part 3): one list of everything that
  needs a developer. Issues are raised automatically from site errors, failed
  nightly steps, integrity findings and support requests waiting for a reply,
  or opened by hand. Every change is kept in the issue's history and the
  event log.
*/

type Tab = "issues" | "errors";
type Show = "active" | "mine" | "closed" | "all";

const SEVERITY_TONE: Record<IssueSeverity, "bad" | "warn" | "neutral"> = { high: "bad", medium: "warn", low: "neutral" };
const STATUS_TONE: Record<IssueStatus, "brand" | "warn" | "good" | "neutral"> = { open: "brand", investigating: "warn", resolved: "good", wont_fix: "neutral" };

const field =
  "min-h-9 rounded-lg border border-white/10 bg-black/30 px-2.5 text-xs text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none";

export default function ResolutionCenterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = use(searchParams);
  const [tab, setTab] = useState<Tab>(params.tab === "errors" ? "errors" : "issues");
  const focusError = typeof params.error === "string" ? params.error : null;

  return (
    <>
      <PageHeader
        title="Resolution Center"
        description="Everything that needs a developer, in one list: site errors, nightly jobs that failed, data integrity problems and support requests still waiting for a reply, plus issues you open yourself. Assign them, change their status and keep notes; every change is logged."
        actions={
          <Segmented
            label="Show"
            value={tab}
            onChange={setTab}
            options={[
              { value: "issues", label: "Issues" },
              { value: "errors", label: "Site errors" },
            ]}
          />
        }
      />
      {tab === "issues" ? <IssuesView /> : <ErrorGroupsView focus={focusError} />}
    </>
  );
}

function IssuesView() {
  const { user, caller } = useConsole();
  const { data, error, loading, refresh, loadedAt, setData } = useConsoleData<IssuesResponse>("/api/console/issues");
  const [show, setShow] = useState<Show>("active");
  const [source, setSource] = useState<IssueSource | "all">("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const issues = useMemo(() => data?.issues ?? [], [data]);
  const active = issues.filter((i) => ACTIVE.includes(i.status));
  const list = issues.filter((i) => {
    if (source !== "all" && i.source !== source) return false;
    if (show === "active") return ACTIVE.includes(i.status);
    if (show === "mine") return ACTIVE.includes(i.status) && i.assignee === caller.uid;
    if (show === "closed") return !ACTIVE.includes(i.status);
    return true;
  });
  const sources = (Object.keys(SOURCE_LABEL) as IssueSource[]).filter((s) => issues.some((i) => i.source === s));
  const developerEmail = (uid: string | null) => (uid ? (data?.developers.find((d) => d.uid === uid)?.email ?? "a developer") : null);

  function replace(issue: IssueRow) {
    if (!data) return;
    const exists = data.issues.some((i) => i.id === issue.id);
    setData({ ...data, issues: exists ? data.issues.map((i) => (i.id === issue.id ? issue : i)) : [issue, ...data.issues] });
  }

  return (
    <>
      {error && !data ? <ErrorNotice error={error} onRetry={refresh} /> : null}

      {!data ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="Open" icon={<LifebuoyIcon className="h-4 w-4" />} value={active.filter((i) => i.status === "open").length} tone={active.length ? "warn" : "good"} sub={active.length ? "not yet picked up" : "Nothing needs a developer"} />
          <StatTile label="Investigating" value={active.filter((i) => i.status === "investigating").length} sub="someone is on it" />
          <StatTile
            label="High severity"
            value={active.filter((i) => i.severity === "high").length}
            tone={active.some((i) => i.severity === "high") ? "bad" : "good"}
            sub={active.some((i) => i.severity === "high") ? "open, high severity" : "None open"}
          />
          <StatTile label="Assigned to you" value={active.filter((i) => i.assignee === caller.uid).length} sub="open or investigating" />
        </div>
      )}

      <div className="mb-3 mt-7 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex max-w-full flex-wrap items-center gap-2 overflow-x-auto">
          <Segmented
            label="Which issues"
            value={show}
            onChange={setShow}
            options={[
              { value: "active", label: `Active (${active.length})` },
              { value: "mine", label: "Mine" },
              { value: "closed", label: "Closed" },
              { value: "all", label: "All" },
            ]}
          />
          {sources.length > 1 ? (
            <label className="flex items-center gap-2 text-xs text-[var(--ink-subtle)]">
              <span className="sr-only">Source</span>
              <select value={source} onChange={(e) => setSource(e.target.value as IssueSource | "all")} className={cx(field, "cursor-pointer")}>
                <option value="all">Every source</option>
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={() => setCreating((v) => !v)} aria-expanded={creating} className="whitespace-nowrap">
            <PlusIcon className="h-4 w-4" />
            New issue
          </Button>
          <RefreshButton onClick={refresh} loading={loading} loadedAt={loadedAt} />
        </div>
      </div>

      {creating ? (
        <NewIssue
          onCancel={() => setCreating(false)}
          onCreated={(issue) => {
            replace(issue);
            setCreating(false);
            setShow("active");
            setExpanded(issue.id);
          }}
          userToken={user}
        />
      ) : null}

      {!data && loading ? (
        <SkeletonRows rows={5} />
      ) : list.length === 0 ? (
        <Empty title={show === "active" ? "Nothing needs a developer" : show === "mine" ? "Nothing is assigned to you" : "No issues here"}>
          {show === "active" ? "New site errors, failed nightly steps, integrity problems and waiting support requests appear here by themselves." : "Change the filter to see more."}
        </Empty>
      ) : (
        <ul className="space-y-2">
          {list.map((issue) => (
            <IssueItem
              key={issue.id}
              issue={issue}
              open={expanded === issue.id}
              onToggle={() => setExpanded(expanded === issue.id ? null : issue.id)}
              assigneeEmail={developerEmail(issue.assignee)}
              developers={data?.developers ?? []}
              onChanged={replace}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function NewIssue({ onCancel, onCreated, userToken }: { onCancel: () => void; onCreated: (issue: IssueRow) => void; userToken: ReturnType<typeof useConsole>["user"] }) {
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState<IssueSeverity>("medium");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ConsoleRequestError | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const body = await consoleJson<{ issue: IssueRow }>(userToken, "/api/console/issues", { method: "POST", body: JSON.stringify({ title, severity, note }) });
      onCreated(body.issue);
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="New issue" description="For anything the site did not raise by itself: a bug someone reported, a follow-up, a check to make." className="mb-4">
      {error ? (
        <div className="mb-3">
          <ErrorNotice error={error} />
        </div>
      ) : null}
      <div className="grid gap-3">
        <label className="grid gap-1.5 text-xs text-[var(--ink-subtle)]">
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className={field} placeholder="Example: Map search is slow on phones" />
        </label>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-subtle)]">
          Severity
          <Segmented
            label="Severity"
            value={severity}
            onChange={setSeverity}
            options={(["low", "medium", "high"] as IssueSeverity[]).map((s) => ({ value: s, label: SEVERITY_LABEL[s] }))}
          />
        </div>
        <label className="grid gap-1.5 text-xs text-[var(--ink-subtle)]">
          Note (optional)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className={cx(field, "py-2 leading-relaxed")} />
        </label>
        <p className="text-[11px] text-[var(--ink-subtle)]">Do not paste anyone&apos;s personal details or messages into an issue.</p>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => void create()} loading={busy} disabled={title.trim().length < 3}>
            Open issue
          </Button>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function IssueItem({
  issue,
  open,
  onToggle,
  assigneeEmail,
  developers,
  onChanged,
}: {
  issue: IssueRow;
  open: boolean;
  onToggle: () => void;
  assigneeEmail: string | null;
  developers: IssuesResponse["developers"];
  onChanged: (issue: IssueRow) => void;
}) {
  const { user, caller } = useConsole();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  const closed = !ACTIVE.includes(issue.status);

  async function patch(change: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const body = await consoleJson<{ issue: IssueRow }>(user, "/api/console/issues", { method: "PATCH", body: JSON.stringify({ id: issue.id, ...change }) });
      onChanged(body.issue);
      if ("note" in change) setNote("");
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="glass glass-stroke overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-start gap-3 px-5 py-4 text-left hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--brand)]"
      >
        <ChevronRightIcon className={cx("mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-subtle)] transition-transform duration-200", open && "rotate-90")} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={SEVERITY_TONE[issue.severity]}>
              {issue.severity === "high" ? <AlertIcon className="mr-1 h-3 w-3" /> : null}
              {SEVERITY_LABEL[issue.severity]}
            </Pill>
            <span className={cx("break-words text-sm font-semibold", closed ? "text-[var(--ink-muted)]" : "text-[var(--ink)]")}>{issue.title}</span>
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-subtle)]">
            <Pill tone={STATUS_TONE[issue.status]}>{STATUS_LABEL[issue.status]}</Pill>
            <span>{SOURCE_LABEL[issue.source]}</span>
            <span>{assigneeEmail ? (issue.assignee === caller.uid ? "Assigned to you" : `Assigned to ${assigneeEmail}`) : "Not assigned"}</span>
            {issue.occurrences > 1 ? <span>Seen {issue.occurrences} times</span> : null}
          </p>
        </div>
        <span className="shrink-0 text-right text-xs text-[var(--ink-subtle)]" title={dateTime(issue.lastSeenAt)}>
          {timeAgo(issue.lastSeenAt)}
        </span>
      </button>

      {open ? (
        <div className="grid gap-5 border-t border-white/[0.06] px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            {error ? (
              <div className="mb-3">
                <ErrorNotice error={error} />
              </div>
            ) : null}
            <Facts
              rows={[
                ["Raised", dateTime(issue.createdAt)],
                ["Last seen", dateTime(issue.lastSeenAt)],
                ["Source", SOURCE_LABEL[issue.source]],
                ...(issue.href
                  ? ([[
                      "Where to look",
                      <Link key="href" href={issue.href} className="text-[var(--brand)] hover:underline">
                        {issue.href.startsWith("/admin") ? "Open in /admin" : "Open in the console"}
                      </Link>,
                    ]] as Array<[string, React.ReactNode]>)
                  : []),
              ]}
            />
            <div className="mt-4 grid gap-3 text-xs text-[var(--ink-subtle)]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-16">Status</span>
                <div className="max-w-full overflow-x-auto">
                  <Segmented
                    label="Status"
                    value={issue.status}
                    onChange={(status) => void patch({ status })}
                    options={(Object.keys(STATUS_LABEL) as IssueStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-16">Severity</span>
                <Segmented
                  label="Severity"
                  value={issue.severity}
                  onChange={(severity) => void patch({ severity })}
                  options={(["low", "medium", "high"] as IssueSeverity[]).map((s) => ({ value: s, label: SEVERITY_LABEL[s] }))}
                />
              </div>
              <label className="flex items-center gap-2">
                <span className="w-16 shrink-0">Assignee</span>
                <select
                  value={issue.assignee ?? ""}
                  disabled={busy}
                  onChange={(e) => void patch({ assignee: e.target.value || null })}
                  className={cx(field, "w-0 min-w-0 flex-1 cursor-pointer truncate")}
                >
                  <option value="">Nobody</option>
                  {developers.map((d) => (
                    <option key={d.uid} value={d.uid}>
                      {d.uid === caller.uid ? `You (${d.email ?? d.uid})` : (d.email ?? d.name ?? d.uid)}
                    </option>
                  ))}
                </select>
              </label>
              {issue.source === "error" ? (
                <p className="text-[11px]">Resolving this also resolves its error group under Site errors; reopening reopens it.</p>
              ) : issue.source === "support" ? (
                <p className="text-[11px]">This closes by itself once the request is answered in /admin.</p>
              ) : null}
            </div>
          </div>

          <div className="min-w-0">
            <p className="mb-2 text-xs font-medium text-[var(--ink-muted)]">History</p>
            <ol className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {[...issue.history].reverse().map((h, i) => (
                <li key={`${h.at}-${i}`} className="rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
                  <p className="break-words text-[var(--ink)]">{h.change}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--ink-subtle)]">
                    {h.by === "system" ? "Automatic" : h.by} · {dateTime(h.at)}
                  </p>
                </li>
              ))}
            </ol>
            <label htmlFor={`note-${issue.id}`} className="mt-3 block text-xs text-[var(--ink-subtle)]">
              Add a note
            </label>
            <textarea
              id={`note-${issue.id}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={2}
              className={cx(field, "mt-1.5 w-full py-2 leading-relaxed")}
              placeholder="What you found, what you tried, what is next"
            />
            <Button className="mt-2" onClick={() => void patch({ note })} loading={busy} disabled={!note.trim()}>
              Add note
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
