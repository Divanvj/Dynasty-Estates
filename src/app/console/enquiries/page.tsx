"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { dateTime, timeAgo, useConsoleData } from "../_lib/console-client";
import type { Forms } from "../_lib/types";
import { Sparkline } from "../_components/aurora-charts";
import { AlertIcon, InboxIcon } from "../_components/console-icons";
import { Delta, Empty, ErrorNotice, Facts, PageHeader, Panel, Pill, RefreshButton, Segmented, Skeleton, SkeletonRows, StatTile, cx } from "../_components/ui";
import { EnquiryDrawer } from "./enquiry-drawer";
import { PaymentDrawer } from "./payment-drawer";
import { PaymentsPanel, type PaymentsData } from "./payments-panel";

/*
  Enquiries (console part 2, managed since part 4a). Every form people send, in
  one place: how many, at which stage, how fast they are answered and which
  ones are still waiting. A row opens the enquiry with its controls; personal
  details stay hidden until "Show", which is recorded (owner, 7 Dec 2026).
*/

type Type = Forms["types"][number]["id"];

const STAGE: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  viewing: "Viewing",
  offer: "Offer",
  won: "Won",
  lost: "Lost",
  vetting: "Vetting",
  approved: "Approved",
  declined: "Declined",
  in_progress: "In progress",
  closed: "Closed",
  verified: "Verified",
  rejected: "Rejected",
};

/** Filter labels: short enough for the segmented control. */
const SHORT: Record<Type, string> = { enquiry: "Enquiries", application: "Applications", support: "Support", package: "Packages", agent: "Agents" };

const stageLabel =(s: string) => STAGE[s] ?? s.replace(/_/g, " ");

function age(hours: number) {
  return hours < 1 ? "under an hour" : hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`;
}

export default function FormsPage() {
  const { data, error, loading, refresh, loadedAt } = useConsoleData<Forms>("/api/console/enquiries");
  const payments = useConsoleData<PaymentsData>("/api/console/payments");
  const [type, setType] = useState<Type | "all" | "waiting" | "payments">("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<{ type: Type; id: string } | null>(null);
  // The payment drawer follows its row through a refresh, so it shows the change it just made.
  const [openPayment, setOpenPayment] = useState<string | null>(null);
  const paymentRow = openPayment ? payments.data?.rows.find((r) => `${r.kind}-${r.id}` === openPayment) ?? null : null;

  const label = useMemo(() => Object.fromEntries((data?.types ?? []).map((t) => [t.id, t.label])) as Record<string, string>, [data]);
  const list = useMemo(
    () =>
      (data?.recent ?? [])
        .filter((r) => (type === "all" ? true : type === "waiting" ? r.waiting : r.type === type))
        .filter((r) => !query.trim() || `${r.about ?? ""} ${r.stage} ${label[r.type] ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())),
    [data, type, query, label],
  );

  return (
    <>
      <PageHeader
        title="Enquiries"
        description="Every form people send: listing enquiries, tenancy applications, support and package requests, and agent applications, and every bill under Payments. Open one to manage it: move its stage, reply, remind the listing's owner, bill a plan, record a payment or verify an agent. Personal details stay hidden until you choose to show them, and each view is recorded."
        actions={
          <RefreshButton
            onClick={() => {
              refresh();
              payments.refresh();
            }}
            loading={loading || payments.loading}
            loadedAt={loadedAt}
          />
        }
      />

      {error && !data ? <ErrorNotice error={error} onRetry={refresh} /> : null}

      {!data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatTile
              label="All forms"
              icon={<InboxIcon className="h-4 w-4" />}
              value={data.totals.all}
              sub={`${data.totals.daily.reduce((a, b) => a + b, 0)} in the last 30 days`}
              footer={<Sparkline values={data.totals.daily} className="h-10 w-full" />}
            />
            <StatTile
              label="This week"
              value={data.totals.thisWeek}
              sub={
                <span className="flex items-center gap-2">
                  {data.totals.lastWeek} the week before <Delta current={data.totals.thisWeek} previous={data.totals.lastWeek} />
                </span>
              }
            />
            <StatTile
              label="Waiting for a reply"
              value={data.totals.needsReply}
              tone={data.totals.needsReply > 0 ? "bad" : "good"}
              sub={
                data.totals.needsReply > 0 ? (
                  <span className="flex items-center gap-1.5 text-[var(--aurora-bad)]">
                    <AlertIcon className="h-3.5 w-3.5" /> still new after a day
                  </span>
                ) : (
                  "Nothing has waited more than a day"
                )
              }
            />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.types.map((t) => {
              const stages = Object.entries(t.stages).sort((a, b) => b[1] - a[1]);
              return (
                <Panel
                  key={t.id}
                  title={t.label}
                  description={t.where}
                  actions={
                    t.total ? (
                      <button type="button" onClick={() => setType(t.id)} className="cursor-pointer text-xs font-medium text-[var(--brand)] hover:underline">
                        Show
                      </button>
                    ) : null
                  }
                >
                  <div className="flex items-end justify-between gap-3">
                    <span className="font-display text-[30px] leading-none text-[var(--ink)] tabular-nums">{t.total}</span>
                    <span className="flex items-center gap-2 text-xs text-[var(--ink-subtle)]">
                      {t.thisWeek} this week <Delta current={t.thisWeek} previous={t.lastWeek} />
                    </span>
                  </div>
                  <div className="mt-3 flex min-h-6 flex-wrap gap-1.5">
                    {stages.length ? (
                      stages.map(([s, n]) => (
                        <Pill key={s} tone={s === "new" ? "brand" : "neutral"}>
                          {stageLabel(s)} {n}
                        </Pill>
                      ))
                    ) : (
                      <span className="text-xs text-[var(--ink-subtle)]">None yet</span>
                    )}
                  </div>
                  <div className="mt-3">
                    <Facts
                      rows={[
                        ...(t.avgFirstReplyHours !== null || t.id === "enquiry" || t.id === "agent"
                          ? ([["Average first reply", t.avgFirstReplyHours === null ? "no replies yet" : `${t.avgFirstReplyHours} h`]] as Array<[string, React.ReactNode]>)
                          : []),
                        [
                          "Waiting over a day",
                          t.needsReply > 0 ? <span className="text-[var(--aurora-bad)]">{t.needsReply}</span> : "None",
                        ],
                        ["Oldest unanswered", t.oldestUnansweredAt ? <span title={dateTime(t.oldestUnansweredAt)}>{timeAgo(t.oldestUnansweredAt)}</span> : "None"],
                      ]}
                    />
                  </div>
                </Panel>
              );
            })}
          </div>

          <div className="mb-3 mt-8 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <h2 className="font-display whitespace-nowrap text-[15px] font-medium text-[var(--ink)]">{type === "payments" ? "Payments" : "Latest enquiries"}</h2>
            <div className="flex max-w-full flex-wrap items-center gap-2">
              {type === "payments" ? null : (
                <>
              <label className="sr-only" htmlFor="enquiry-search">Search enquiries</label>
              <input
                id="enquiry-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by listing or stage"
                className="min-h-9 w-56 max-w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none"
              />
                </>
              )}
            <div className="max-w-full overflow-x-auto">
              <Segmented
                value={type}
                onChange={setType}
                label="Show forms"
                options={[
                  { value: "all", label: "All" },
                  { value: "waiting", label: `Waiting (${data.totals.needsReply})` },
                  ...data.types.filter((t) => t.total).map((t) => ({ value: t.id, label: SHORT[t.id] })),
                  { value: "payments", label: payments.data ? `Payments (${payments.data.openCount})` : "Payments" },
                ]}
              />
            </div>
            </div>
          </div>

          {type === "payments" ? (
            payments.error && !payments.data ? (
              <ErrorNotice error={payments.error} onRetry={payments.refresh} />
            ) : !payments.data ? (
              <SkeletonRows rows={4} />
            ) : (
              <PaymentsPanel data={payments.data} onOpen={(r) => setOpenPayment(`${r.kind}-${r.id}`)} />
            )
          ) : loading && !data ? (
            <SkeletonRows rows={5} />
          ) : list.length === 0 ? (
            <Empty title={type === "waiting" ? "Nothing is waiting for a reply" : "No forms yet"} />
          ) : (
            <div className="glass glass-stroke overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[var(--ink-subtle)]">
                    <th scope="col" className="px-4 py-3 font-medium">Received</th>
                    <th scope="col" className="px-3 py-3 font-medium">Type</th>
                    <th scope="col" className="px-3 py-3 font-medium">About</th>
                    <th scope="col" className="px-3 py-3 font-medium">Stage</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Age</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr
                      key={`${r.type}-${r.id}`}
                      onClick={() => setOpen({ type: r.type, id: r.id })}
                      className="cursor-pointer border-b border-white/[0.04] last:border-0 hover:bg-white/[0.03]"
                    >
                      <td className="px-4 py-3 text-[var(--ink-muted)]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen({ type: r.type, id: r.id });
                          }}
                          className="cursor-pointer text-left hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
                          aria-label={`Open the ${label[r.type] ?? "enquiry"} from ${dateTime(r.createdAt)}`}
                        >
                          {dateTime(r.createdAt)}
                        </button>
                      </td>
                      <td className="px-3 py-3 text-[var(--ink)]">{label[r.type]}</td>
                      <td className="px-3 py-3 text-[var(--ink-muted)]">
                        {r.about ? (
                          r.href ? (
                            <Link href={r.href} onClick={(e) => e.stopPropagation()} className="text-[var(--brand)] hover:underline">
                              {r.about}
                            </Link>
                          ) : (
                            r.about
                          )
                        ) : (
                          <span className="text-[var(--ink-subtle)]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Pill tone={r.stage === "new" ? "brand" : "neutral"}>{stageLabel(r.stage)}</Pill>
                      </td>
                      <td className={cx("px-4 py-3 text-right tabular-nums", r.waiting ? "text-[var(--aurora-bad)]" : "text-[var(--ink-muted)]")}>
                        {r.waiting ? (
                          <span className="inline-flex items-center gap-1">
                            <AlertIcon className="h-3.5 w-3.5" /> {age(r.ageHours)}
                          </span>
                        ) : (
                          age(r.ageHours)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {type === "payments" ? null : <p className="mt-3 text-xs text-[var(--ink-subtle)]">Click a row to open it. Shows the latest 100.</p>}
        </>
      )}
      {open ? <EnquiryDrawer type={open.type} id={open.id} onClose={() => setOpen(null)} onChanged={() => void refresh()} /> : null}
      {paymentRow ? <PaymentDrawer key={openPayment} row={paymentRow} onClose={() => setOpenPayment(null)} onChanged={() => void payments.refresh()} /> : null}
    </>
  );
}
