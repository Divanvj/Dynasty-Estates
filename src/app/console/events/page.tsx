"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { dateTime, useConsoleData } from "../_lib/console-client";
import type { LogEvent } from "../_lib/types";
import { Button, Empty, ErrorNotice, PageHeader, RefreshButton, Segmented, SkeletonRows, cx } from "../_components/ui";

/*
  Event log (console design, part 2): every source on one timeline, newest
  first, grouped by day. Filters: faults & errors, people, listings,
  enquiries & forms, deploys & maintenance, security. Paged on the page.
*/

type Range = "1h" | "24h" | "7d" | "30d";
type Category = LogEvent["category"];
type Filter = "all" | "faults" | "people" | "listings" | "forms" | "deploys" | "security";

const FILTERS: Array<{ id: Filter; label: string; match: (e: LogEvent) => boolean }> = [
  { id: "all", label: "Everything", match: () => true },
  { id: "faults", label: "Faults & errors", match: (e) => e.severity !== "info" || e.category === "errors" },
  { id: "people", label: "People", match: (e) => e.category === "accounts" },
  { id: "listings", label: "Listings", match: (e) => e.category === "listings" || e.category === "admin" },
  { id: "forms", label: "Enquiries & forms", match: (e) => e.category === "enquiries" || e.category === "support" },
  { id: "deploys", label: "Deploys & maintenance", match: (e) => e.category === "deploys" || e.category === "code" || e.category === "console" },
  { id: "security", label: "Security", match: (e) => e.category === "security" },
];

const SOURCE: Record<Category, string> = {
  accounts: "Account",
  listings: "Listing",
  enquiries: "Enquiry",
  support: "Support",
  admin: "Moderation",
  console: "Console",
  errors: "Error",
  code: "Code",
  deploys: "Deploy",
  security: "Security",
};

const PAGE = 60;

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "long", day: "numeric", month: "long" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-ZA", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" });

export default function EventsPage() {
  const [range, setRange] = useState<Range>("24h");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const { data, error, loading, refresh, loadedAt } = useConsoleData<{ events: LogEvent[]; unavailable: string[] }>(`/api/console/events?range=${range}`);

  const counts = useMemo(() => {
    const events = data?.events ?? [];
    return Object.fromEntries(FILTERS.map((f) => [f.id, events.filter(f.match).length])) as Record<Filter, number>;
  }, [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = FILTERS.find((f) => f.id === filter)!.match;
    return (data?.events ?? []).filter((e) => match(e) && (!q || `${e.title} ${e.detail} ${e.actor ?? ""}`.toLowerCase().includes(q)));
  }, [data, filter, query]);

  const days = useMemo(() => {
    const out: Array<{ day: string; events: LogEvent[] }> = [];
    for (const e of filtered.slice(0, shown)) {
      const day = dayKey(e.at);
      const last = out[out.length - 1];
      if (last && last.day === day) last.events.push(e);
      else out.push({ day, events: [e] });
    }
    return out;
  }, [filtered, shown]);

  return (
    <>
      <PageHeader
        title="Event log"
        description="Everything the platform recorded on one timeline, newest first: accounts, listings, enquiries and forms, moderation, deploys, the nightly job, console actions and errors. Times are South African."
        actions={<RefreshButton onClick={refresh} loading={loading} loadedAt={loadedAt} />}
      />

      <div className="glass glass-stroke mb-4 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        <Segmented
          label="Time range"
          value={range}
          onChange={(v) => {
            setRange(v);
            setShown(PAGE);
          }}
          options={[
            { value: "1h", label: "Last hour" },
            { value: "24h", label: "24 hours" },
            { value: "7d", label: "7 days" },
            { value: "30d", label: "30 days" },
          ]}
        />
        <label className="relative flex-1">
          <span className="sr-only">Search events</span>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Search by action, page, commit or account"
            className="min-h-9 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none"
          />
        </label>
        <span className="shrink-0 text-xs text-[var(--ink-subtle)] tabular-nums">{data ? `${filtered.length} events` : ""}</span>
      </div>

      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Show events of type">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => {
              setFilter(f.id);
              setShown(PAGE);
            }}
            className={cx(
              "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)]",
              filter === f.id
                ? "aurora-grad-fill border-transparent text-white"
                : "border-white/10 bg-white/[0.03] text-[var(--ink-muted)] hover:border-white/20 hover:text-[var(--ink)]",
            )}
          >
            {f.label}
            <span className={cx("tabular-nums", filter === f.id ? "text-white/80" : f.id === "faults" && counts.faults > 0 ? "text-[var(--aurora-bad)]" : "text-[var(--ink-subtle)]")}>
              {data ? counts[f.id] : ""}
            </span>
          </button>
        ))}
      </div>

      {error ? <ErrorNotice error={error} onRetry={refresh} /> : null}
      {data?.unavailable.length ? (
        <p className="mb-4 rounded-lg border border-[rgba(255,196,107,0.25)] bg-[rgba(255,196,107,0.06)] px-3 py-2 text-xs text-[var(--aurora-warn)]">
          Not included right now: {data.unavailable.join("; ")}.
        </p>
      ) : null}

      {!data && loading ? (
        <SkeletonRows rows={8} />
      ) : filtered.length === 0 ? (
        <Empty title="Nothing in this range">{filter === "all" && !query ? "Try a longer range." : "Try another filter or a longer range."}</Empty>
      ) : (
        <div className="space-y-6">
          {days.map(({ day, events }) => (
            <section key={day} aria-label={day}>
              <h2 className="font-display mb-2 text-[12px] font-medium uppercase tracking-[0.14em] text-[var(--ink-subtle)]">{day}</h2>
              <ol className="glass glass-stroke divide-y divide-white/[0.05]">
                {events.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 px-4 py-3 text-xs sm:px-5">
                    <time dateTime={e.at} title={dateTime(e.at)} className="font-code w-11 shrink-0 pt-px text-[var(--ink-subtle)] tabular-nums">
                      {clock(e.at)}
                    </time>
                    <span
                      className={cx(
                        "mt-1 h-2 w-2 shrink-0 rounded-full",
                        e.severity === "error"
                          ? "bg-[var(--aurora-bad)] shadow-[0_0_8px_rgba(255,122,138,0.6)]"
                          : e.severity === "warning"
                            ? "bg-[var(--aurora-warn)] shadow-[0_0_8px_rgba(255,196,107,0.5)]"
                            : "bg-white/25",
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[var(--ink)]">
                        {e.href ? (
                          <Link href={e.href} className="hover:underline">
                            {e.title}
                          </Link>
                        ) : (
                          e.title
                        )}
                        {e.severity !== "info" ? <span className="sr-only"> ({e.severity})</span> : null}
                      </p>
                      {e.detail ? <p className="mt-0.5 break-words text-[var(--ink-muted)]">{e.detail}</p> : null}
                      {e.actor ? <p className="mt-0.5 text-[var(--ink-subtle)]">{e.actor}</p> : null}
                    </div>
                    <span className="hidden shrink-0 rounded-md border border-white/[0.08] px-1.5 py-0.5 text-[10.5px] text-[var(--ink-subtle)] sm:inline">{SOURCE[e.category]}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          {filtered.length > shown ? (
            <div className="flex items-center justify-center gap-3">
              <Button onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, filtered.length - shown)} more</Button>
              <span className="text-xs text-[var(--ink-subtle)]">
                {shown} of {filtered.length}
              </span>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
