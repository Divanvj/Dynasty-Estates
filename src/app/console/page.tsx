"use client";

import Link from "next/link";

import { goLiveShare, uptimeLabel } from "@/lib/health-strip";

import { formatInt, shortSha, timeAgo, useConsoleData } from "./_lib/console-client";
import type { Dashboard, GoLiveCheck, HealthSummary, Overview } from "./_lib/types";
import { AreaChart, BarChart, Gauge, HealthStrip, Sparkline } from "./_components/aurora-charts";
import { AlertIcon, BugIcon, ChevronRightIcon, DatabaseIcon, PulseIcon, RocketIcon, UsersGearIcon } from "./_components/console-icons";
import {
  Delta,
  Empty,
  ErrorNotice,
  Facts,
  PageHeader,
  Panel,
  Pill,
  RefreshButton,
  Skeleton,
  StatTile,
  StateBadge,
  cx,
} from "./_components/ui";

/*
  The console dashboard (design 2026-12-04, "Dashboard, top to bottom"):
  site health first, then People & Enquiries, then Listings & views. Every
  figure comes from a console route; a block that cannot load says so.
*/

const ROLE_LABEL: Record<string, string> = {
  developer: "Developers",
  admin: "Admins",
  moderator: "Moderators",
  agent: "Agents",
  seller: "Private listers",
  buyer: "Buyers",
  none: "No role yet",
};

const STAGE_LABEL: Record<string, string> = { new: "New", viewing: "Viewing", offer: "Offer", closed: "Closed", contacted: "Contacted" };

const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-ZA", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" });

function lcpVerdict(ms: number | null): { tone: "good" | "warn" | "bad" | "neutral"; text: string } {
  if (ms === null) return { tone: "neutral", text: "No visits measured this week" };
  if (ms <= 2500) return { tone: "good", text: "Good (Google's target is 2.5 s or less)" };
  if (ms <= 4000) return { tone: "warn", text: "Needs improvement (target 2.5 s)" };
  return { tone: "bad", text: "Poor (target 2.5 s)" };
}

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="mb-3 mt-9 flex items-baseline justify-between gap-3">
      <h2 className="font-display text-[13px] font-medium uppercase tracking-[0.14em] text-[var(--ink-subtle)]">{children}</h2>
      {hint ? <span className="text-xs text-[var(--ink-subtle)]">{hint}</span> : null}
    </div>
  );
}

function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand)] hover:underline">
      {children}
      <ChevronRightIcon className="h-3.5 w-3.5" />
    </Link>
  );
}

// ---------------------------------------------------------------- health

function HealthRow({ health, goLive, overview }: {
  health: ReturnType<typeof useConsoleData<HealthSummary>>;
  goLive: ReturnType<typeof useConsoleData<{ checks: GoLiveCheck[] }>>;
  overview: ReturnType<typeof useConsoleData<Overview>>;
}) {
  const h = health.data;
  const share = goLive.data ? goLiveShare(goLive.data.checks) : null;
  const passed = goLive.data?.checks.filter((c) => c.state === "ok").length ?? 0;
  const o = overview.data;
  const lcp = o?.vitals.lcpP75 ?? null;
  const verdict = lcpVerdict(lcp);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Panel title="Uptime" description="Google checks the home page every 5 minutes from three continents.">
        {health.error && !h ? (
          <ErrorNotice error={health.error} onRetry={health.refresh} />
        ) : !h ? (
          <Skeleton className="mx-auto h-[164px] w-[164px] rounded-full" />
        ) : (
          <div className="flex items-center gap-4">
            <Gauge
              value={h.uptime.ratio === null ? null : h.uptime.ratio * 100}
              display={h.uptime.ratio === null ? undefined : `${(h.uptime.ratio * 100).toFixed(h.uptime.ratio === 1 ? 0 : 2)}%`}
              label="Uptime"
              caption={uptimeLabel(h.uptime.ratio, h.uptime.since, Date.parse(h.checkedAt))}
            />
            <div className="min-w-0 text-xs leading-relaxed text-[var(--ink-muted)]">
              <p>{uptimeLabel(h.uptime.ratio, h.uptime.since, Date.parse(h.checkedAt))}</p>
              <p className="mt-2">
                Latest check:{" "}
                {h.uptime.lastCheckOk === null ? "none yet" : h.uptime.lastCheckOk ? <span className="text-[var(--aurora-good)]">site up</span> : <span className="text-[var(--aurora-bad)]">site down</span>}
              </p>
              {h.uptime.error ? <p className="mt-2 text-[var(--aurora-warn)]">Could not read the uptime check: {h.uptime.error}</p> : null}
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Go-live checklist" description="Automatic checks of what must be true before launch." actions={<PanelLink href="/console/go-live">Open</PanelLink>}>
        {goLive.error && !goLive.data ? (
          <ErrorNotice error={goLive.error} onRetry={goLive.refresh} />
        ) : !goLive.data ? (
          <Skeleton className="mx-auto h-[164px] w-[164px] rounded-full" />
        ) : (
          <Link href="/console/go-live" className="flex items-center gap-4 rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--brand)]">
            <Gauge value={share} label="Go-live checks passed" tone="rose" />
            <div className="text-xs leading-relaxed text-[var(--ink-muted)]">
              <p>
                <span className="font-display text-[22px] text-[var(--ink)] tabular-nums">{passed}</span> of {goLive.data.checks.length} checks pass
              </p>
              <p className="mt-1">{goLive.data.checks.filter((c) => c.state === "error").length} failing, {goLive.data.checks.filter((c) => c.state === "warning").length} to look at</p>
            </div>
          </Link>
        )}
      </Panel>

      <Panel title="Errors" description="Crashes and failed requests reported by visitors' browsers, last 7 days." actions={<PanelLink href="/console/errors">Open</PanelLink>}>
        {overview.error && !o ? (
          <ErrorNotice error={overview.error} onRetry={overview.refresh} />
        ) : !o ? (
          <Skeleton className="h-24" />
        ) : (
          <div>
            <div className="flex items-end gap-3">
              <span className="font-display text-[34px] leading-none text-[var(--ink)] tabular-nums">{formatInt(o.errors.occurrences.current)}</span>
              <Delta current={o.errors.occurrences.current} previous={o.errors.occurrences.previous} invert />
            </div>
            <Facts
              rows={[
                ["Unresolved error types", o.errors.openGroups > 0 ? <span className="text-[var(--aurora-bad)]">{o.errors.openGroups}</span> : "None"],
                ["Last error", o.errors.lastAt ? timeAgo(o.errors.lastAt) : "None recorded"],
              ]}
            />
          </div>
        )}
      </Panel>

      <Panel title="Speed" description="How long the main content takes to appear for 3 in 4 visitors (LCP), last 7 days." actions={<PanelLink href="/console/performance">Open</PanelLink>}>
        {overview.error && !o ? (
          <ErrorNotice error={overview.error} onRetry={overview.refresh} />
        ) : !o ? (
          <Skeleton className="h-24" />
        ) : (
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-[34px] leading-none text-[var(--ink)] tabular-nums">{lcp === null ? "—" : (lcp / 1000).toFixed(1)}</span>
              {lcp !== null ? <span className="text-sm text-[var(--ink-subtle)]">seconds</span> : null}
            </div>
            <p className={cx("mt-2 text-xs", verdict.tone === "good" && "text-[var(--aurora-good)]", verdict.tone === "warn" && "text-[var(--aurora-warn)]", verdict.tone === "bad" && "text-[var(--aurora-bad)]", verdict.tone === "neutral" && "text-[var(--ink-subtle)]")}>
              {verdict.text}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-subtle)]">{formatInt(o.vitals.samples)} measurements</p>
          </div>
        )}
      </Panel>

      <Panel title="Deploys" description="The latest App Hosting rollouts from main." actions={<PanelLink href="/console/deploys">Open</PanelLink>}>
        {health.error && !h ? (
          <ErrorNotice error={health.error} onRetry={health.refresh} />
        ) : !h ? (
          <Skeleton className="h-24" />
        ) : h.rollouts.length === 0 ? (
          <Empty title="No rollouts readable">App Hosting could not be read from the server.</Empty>
        ) : (
          <ul className="space-y-2.5">
            {h.rollouts.slice(0, 3).map((r) => (
              <li key={r.id} className="flex items-start gap-3 text-xs">
                <StateBadge state={r.state === "SUCCEEDED" ? "ok" : r.state === "FAILED" ? "error" : "warning"} label={r.state === "SUCCEEDED" ? "Live" : r.state.toLowerCase()} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[var(--ink)]" title={r.message ?? undefined}>{r.message?.split("\n")[0] ?? r.id}</p>
                  <p className="mt-0.5 text-[var(--ink-subtle)]">
                    <span className="font-code">{shortSha(r.sha)}</span> · {timeAgo(r.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Firebase" description="Security rules, backups and today's database use." actions={<PanelLink href="/console/firebase">Open</PanelLink>}>
        {health.error && !h ? (
          <ErrorNotice error={health.error} onRetry={health.refresh} />
        ) : !h ? (
          <Skeleton className="h-24" />
        ) : (
          <Facts
            rows={[
              ["Security rules", h.items.find((i) => i.id === "rules")?.detail ?? "—"],
              ["Point-in-time recovery", h.backups.pitr === null ? "not readable" : h.backups.pitr ? "On (7 days)" : <span className="text-[var(--aurora-bad)]">Off</span>],
              ["Last backup", h.backups.lastBackupAt ? timeAgo(h.backups.lastBackupAt) : "none yet"],
              ["Reads, last 24 h", formatInt(h.firestore.readsToday)],
              ["Writes, last 24 h", formatInt(h.firestore.writesToday)],
            ]}
          />
        )}
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- people & enquiries

function PeopleRow({ dash }: { dash: ReturnType<typeof useConsoleData<Dashboard>> }) {
  const d = dash.data;
  if (dash.error && !d) return <ErrorNotice error={dash.error} onRetry={dash.refresh} />;
  if (!d) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-40" />
        ))}
      </div>
    );
  }
  const newThisMonth = d.people.newDaily.reduce((a, b) => a + b, 0);
  const roles = Object.entries(d.people.byRole).sort((a, b) => b[1] - a[1]);
  const stages = Object.entries(d.forms.stages).sort((a, b) => b[1] - a[1]);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile
        label="Accounts"
        icon={<UsersGearIcon className="h-4 w-4" />}
        value={formatInt(d.people.total)}
        sub={`${newThisMonth} new in the last 30 days`}
        href="/console/users"
        footer={<Sparkline values={d.people.newDaily} className="h-10 w-full" />}
      />
      <StatTile
        label="E-mail confirmed"
        value={d.people.confirmedPct === null ? "—" : `${d.people.confirmedPct}%`}
        sub="of accounts with an e-mail address"
        tone={d.people.confirmedPct === null ? "neutral" : d.people.confirmedPct >= 80 ? "good" : "warn"}
        footer={
          <div className="flex flex-wrap gap-1.5">
            {roles.map(([role, n]) => (
              <Pill key={role}>
                {ROLE_LABEL[role] ?? role} {n}
              </Pill>
            ))}
          </div>
        }
      />
      <StatTile
        label="Enquiries & applications"
        value={formatInt(d.forms.thisWeek)}
        sub={
          <span className="flex items-center gap-2">
            this week <Delta current={d.forms.thisWeek} previous={d.forms.lastWeek} />
          </span>
        }
        footer={
          stages.length ? (
            <div className="flex flex-wrap gap-1.5">
              {stages.map(([stage, n]) => (
                <Pill key={stage} tone={stage === "new" ? "brand" : "neutral"}>
                  {STAGE_LABEL[stage] ?? stage} {n}
                </Pill>
              ))}
            </div>
          ) : (
            <span className="text-xs text-[var(--ink-subtle)]">None filed yet</span>
          )
        }
      />
      <StatTile
        label="Waiting on us"
        value={formatInt(d.forms.needsReply)}
        tone={d.forms.needsReply > 0 || d.people.agentsWaiting > 0 ? "bad" : "good"}
        sub={
          d.forms.needsReply > 0 ? (
            <span className="flex items-center gap-1.5 text-[var(--aurora-bad)]">
              <AlertIcon className="h-3.5 w-3.5" /> enquiries unanswered for over a day
            </span>
          ) : (
            "No enquiry has waited over a day"
          )
        }
        footer={
          <Facts
            rows={[
              ["Average first reply", d.forms.avgFirstReplyHours === null ? "no replies yet" : `${d.forms.avgFirstReplyHours} h`],
              ["Agents awaiting approval", d.people.agentsWaiting > 0 ? <span className="text-[var(--aurora-warn)]">{d.people.agentsWaiting}</span> : "None"],
            ]}
          />
        }
      />
    </div>
  );
}

// ---------------------------------------------------------------- listings

function ListingsRow({ dash }: { dash: ReturnType<typeof useConsoleData<Dashboard>> }) {
  const d = dash.data;
  if (dash.error && !d) return <ErrorNotice error={dash.error} onRetry={dash.refresh} />;
  if (!d) {
    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.2fr)]">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-60" />
        ))}
      </div>
    );
  }
  const l = d.listings;
  const views = l.viewsDaily.reduce((a, b) => a + b, 0);
  const prevViews = l.viewsPrevDaily.reduce((a, b) => a + b, 0);
  const labels = l.days.map(dayLabel);
  const enquiries = l.enquiriesDaily.reduce((a, b) => a + b, 0);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.2fr)]">
      <StatTile
        label="Listings on the site"
        icon={<DatabaseIcon className="h-4 w-4" />}
        value={formatInt(l.live)}
        sub={`real listings, plus ${l.examples} labelled example${l.examples === 1 ? "" : "s"}`}
        footer={
          <Facts
            rows={[
              ["Views, last 30 days", formatInt(views)],
              ["Enquiries, last 14 days", formatInt(enquiries)],
            ]}
          />
        }
      />
      <Panel
        title="Listing views"
        description="Every listing page view per day, last 30 days, against the 30 days before."
        actions={<Delta current={views} previous={prevViews} />}
      >
        {views === 0 && prevViews === 0 ? (
          <Empty title="No views counted yet" />
        ) : (
          <AreaChart current={l.viewsDaily} previous={l.viewsPrevDaily} labels={labels} title="Listing views per day" valueLabel={(n) => `${formatInt(n)} views`} />
        )}
      </Panel>
      <Panel title="Enquiries" description="New enquiries per day, last 14 days.">
        {enquiries === 0 ? (
          <Empty title="No enquiries in the last 14 days" />
        ) : (
          <BarChart values={l.enquiriesDaily} labels={labels.slice(-14)} title="Enquiries per day" valueLabel={(n) => `${n} ${n === 1 ? "enquiry" : "enquiries"}`} />
        )}
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- page

export default function DashboardPage() {
  const health = useConsoleData<HealthSummary>("/api/console/health-summary");
  const goLive = useConsoleData<{ checks: GoLiveCheck[] }>("/api/console/go-live");
  const overview = useConsoleData<Overview>("/api/console/overview?period=week");
  const dash = useConsoleData<Dashboard>("/api/console/dashboard");

  const loading = health.loading || goLive.loading || overview.loading || dash.loading;
  const refresh = () => {
    void health.refresh();
    void goLive.refresh();
    void overview.refresh();
    void dash.refresh();
  };

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Is the site healthy, who is using it, and what is happening on the listings. Live figures only: a block that cannot be read says so."
        actions={<RefreshButton onClick={refresh} loading={loading} loadedAt={health.loadedAt} />}
      />

      {health.error && !health.data ? (
        <ErrorNotice error={health.error} onRetry={health.refresh} />
      ) : health.data ? (
        <HealthStrip items={health.data.items} />
      ) : (
        <Skeleton className="h-14" />
      )}

      <SectionTitle hint={health.data ? `Checked ${timeAgo(health.data.checkedAt)}` : undefined}>
        <span className="inline-flex items-center gap-2">
          <PulseIcon className="h-4 w-4" /> Site health
        </span>
      </SectionTitle>
      <HealthRow health={health} goLive={goLive} overview={overview} />

      <SectionTitle hint={<PanelLink href="/console/forms">Enquiries & forms</PanelLink>}>
        <span className="inline-flex items-center gap-2">
          <UsersGearIcon className="h-4 w-4" /> People & enquiries
        </span>
      </SectionTitle>
      <PeopleRow dash={dash} />

      <SectionTitle>
        <span className="inline-flex items-center gap-2">
          <RocketIcon className="h-4 w-4" /> Listings & views
        </span>
      </SectionTitle>
      <ListingsRow dash={dash} />

      {dash.data?.capped || overview.data?.capped ? (
        <p className="mt-6 flex items-center gap-2 text-xs text-[var(--aurora-warn)]">
          <BugIcon className="h-4 w-4" /> Some collections passed the console&apos;s read limit; counts above are lower bounds.
        </p>
      ) : null}
    </div>
  );
}
