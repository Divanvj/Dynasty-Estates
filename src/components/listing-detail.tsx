"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { AgeChip, attentionBoxClass, emptyBoxClass, errorBoxClass, formatAge, linkClass, panelClass, primaryButtonClass, secondaryButtonClass } from "@/components/dashboard-ui";
import { EnquiryList, useOwnerInquiries } from "@/components/enquiry-inbox";
import { ListingActionsMenu } from "@/components/listing-actions-menu";
import { ListingSale } from "@/components/listing-sale";
import { PackageChooser, PaymentPanel, useAccountPayments } from "@/components/payment-panel";
import { ArrowLeftIcon, CheckIcon } from "@/components/icons";
import Sparkline from "@/components/sparkline";
import { accountApi } from "@/lib/account-api";
import { formatDate, formatNumber } from "@/lib/formatters";
import { demandSentences, type ListingDemand } from "@/lib/listing-demand";
import {
  compareWithArea,
  daysOnMarket,
  getLiveComparables,
  type AreaComparison,
} from "@/lib/listing-insights";
import { statusView } from "@/lib/listing-labels";
import { listingScore, SCORE_FIX } from "@/lib/listing-score";
import { reviewWords } from "@/lib/listing-review";
import { lastDays, seriesFor, sastDay, sumStats, weekChangeWords, weekOnWeek, type DayStats } from "@/lib/listing-stats";
import { getListingStats } from "@/lib/listing-stats-client";
import { asStage, medianReplyMs, REACHED_OFFER, REACHED_VIEWING, type SellerInquiry } from "@/lib/seller-inquiries";
import { CLOSED_LISTING_STATUSES, MANDATE_LABEL, scoreInputOf, setListingMandate, type MandateType, type SellerListing } from "@/lib/seller-listings";
import { sastToday } from "@/lib/practitioner-compliance";
import { COUNTING_SINCE, VIEW_NOTE } from "@/lib/console-figures";
import { PUBLIC_LISTING_STATUSES } from "@/lib/types/domain";
import { useAccountUid, useOwnerListings } from "@/lib/use-owner-listings";

// Pattern 2 — Detail / Record (docs/dashboards/PLAN.md, Phase B). One of the
// signed-in account's own listings: Overview · Performance · Enquiries. Used by
// /agent/listings/[id] and /seller/listings/[id]. The seller report (Phase C)
// is its own print page, linked from the header.

const DAYS = 30;

type Tab = "overview" | "performance" | "enquiries";

/** "2 Mar", with the year only when it isn't this year. */
function dayMonth(iso: string): string {
  const text = formatDate(iso);
  return text.endsWith(String(new Date().getFullYear())) ? text.replace(/ \d{4}$/, "") : text;
}

function shortDay(day: string): string {
  return formatDate(`${day}T12:00:00Z`).replace(/ \d{4}$/, "");
}

export default function ListingDetail({
  listingId,
  backHref,
  backLabel,
  basePath,
}: {
  listingId: string;
  backHref: string;
  backLabel: string;
  /** Where this account's listing pages live: /agent/listings or /seller/listings. */
  basePath: string;
}) {
  const uid = useAccountUid();
  const listings = useOwnerListings(uid);
  const inbox = useOwnerInquiries(uid);
  // Lister console A3: this listing's package, or the agent's plan.
  const payments = useAccountPayments(uid);
  // ?tab=overview|enquiries opens that tab (links from the dashboard).
  const search = useSearchParams();
  const requested = search?.get("tab");
  // ?mark=sold (the More menu on a list's row) opens the sale form.
  const [saleFormOpen, setSaleFormOpen] = useState(search?.get("mark") === "sold");
  const [tab, setTab] = useState<Tab>(requested === "overview" || requested === "enquiries" ? requested : "performance");
  const listing = listings.items.find((item) => item.id === listingId) ?? null;
  const enquiries = inbox.items.filter((item) => item.propertyId === listingId);
  // Agents work enquiries through stages; private sellers keep New / Contacted.
  const pipeline = basePath.startsWith("/agent");

  const back = (
    <Link href={backHref} className={`mb-4 inline-flex items-center gap-1.5 text-sm ${linkClass}`}>
      <ArrowLeftIcon className="h-4 w-4" /> {backLabel}
    </Link>
  );

  if (listings.state === "loading") {
    return <>{back}<p role="status" className="text-sm text-slate-600 dark:text-slate-300">Loading the listing…</p></>;
  }
  if (listings.state === "error") {
    return <>{back}<p role="alert" className={errorBoxClass}>This listing couldn&rsquo;t be loaded. Check your connection and refresh the page.</p></>;
  }
  if (!listing) {
    return <>{back}<p className={emptyBoxClass}>This listing isn&rsquo;t one of yours, or it no longer exists.</p></>;
  }

  const isPublic = (PUBLIC_LISTING_STATUSES as readonly string[]).includes(listing.status);
  const dom = daysOnMarket(listing);
  const pkg = payments.data?.packages.find((p) => p.listingId === listing.id) ?? null;
  const plan = payments.data?.plan ?? null;
  // Waiting for payment, or paused for it: paying is the next step, so it goes first.
  const paymentDue = (listing.status === "Approved" && listing.waitingFor === "payment") || (listing.status === "Paused" && listing.pausedBy === "payment");
  const dueBill = paymentDue ? (pkg ?? plan?.bill ?? null) : null;
  // Approved before it had a package: the lister chooses one here.
  const choosePackage = paymentDue && !pkg && payments.data?.needsPackage === true;
  const tabs: { key: Tab; label: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "performance", label: "Performance" },
    { key: "enquiries", label: `Enquiries${inbox.state === "ready" ? ` (${enquiries.length})` : ""}` },
  ];

  return (
    <>
      {back}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-[-0.04em] text-slate-900 md:text-4xl dark:text-white">{listing.title}</h1>
          {/* Status and key facts stand in for a description line. */}
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
            <AgeChip {...statusView(listing)} />
            <span className="font-semibold text-slate-900 dark:text-white">{listing.price}</span>
            {listing.location ? <span>{listing.location}</span> : null}
            {dom !== null ? <span>{dom} {dom === 1 ? "day" : "days"} {listing.publishedAt ? "on the market" : "since filed"}</span> : null}
            {pkg ? <span>{pkg.itemName}{pkg.endsAt ? ` · ends ${dayMonth(pkg.endsAt)}` : ""}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {/* One editor for both portals; ?from brings Save and Back here. */}
          {!CLOSED_LISTING_STATUSES.includes(listing.status) ? (
            <Link href={`/seller/listings/${listing.id}/edit?from=${pipeline ? "agent" : "seller"}`} className={primaryButtonClass}>
              Edit listing
            </Link>
          ) : null}
          {/* Everything else (copy, share, the seller or listing report, status
              moves, mark as sold) is in the More menu (design 6.7). */}
          <ListingActionsMenu
            listing={listing}
            basePath={basePath === "/agent/listings" ? "/agent/listings" : "/seller/listings"}
            from={pipeline ? "agent" : "seller"}
            onChanged={listings.reload}
            onMarkSold={() => setSaleFormOpen(true)}
          />
          {isPublic ? (
            <Link href={`/property/${listing.id}`} className={linkClass}>Open the public listing</Link>
          ) : null}
        </div>
      </div>

      {/* Mark as sold or let, opened from the More menu, or the recorded sale (lib/sales.ts). */}
      <ListingSale listing={listing} onChanged={listings.reload} formOpen={saleFormOpen} onFormOpenChange={setSaleFormOpen} />

      <ReviewStatus listing={listing} from={pipeline ? "agent" : "seller"}>
        {listing.status === "Approved" && listing.waitingFor === "room" && plan && plan.limit !== null ? (
          <p className="mt-2">
            Your {plan.planName} plan{plan.agency ? " (your agency's)" : ""}: {plan.live} of {plan.limit} live listings in use.{" "}
            <Link href="/pricing?for=agents" className={linkClass}>See plans</Link>
          </p>
        ) : null}
      </ReviewStatus>

      {dueBill && uid ? (
        <section aria-labelledby="payment-heading" className="mb-5">
          <h2 id="payment-heading" className="mb-2 text-lg font-semibold text-slate-900 dark:text-white">
            {dueBill.kind === "package" ? "Package and payment" : "Your plan's payment"}
          </h2>
          <PaymentPanel data={dueBill} uid={uid} onChanged={() => { payments.reload(); listings.reload(); }} primary />
        </section>
      ) : choosePackage ? (
        <section aria-label="Package and payment" className="mb-5">
          <PackageChooser listingId={listing.id} listingType={listing.listingType === "rent" ? "rent" : "sale"} onChosen={() => { payments.reload(); listings.reload(); }} />
        </section>
      ) : null}

      <div role="tablist" aria-label="Listing sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-[var(--dash-line-2)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            id={`tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`panel-${t.key}`}
            onClick={() => setTab(t.key)}
            className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-4 text-sm font-semibold ${
              tab === t.key
                ? "border-[var(--dash-d1)] text-slate-900 dark:text-white"
                : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "overview" ? (
          <>
            {pipeline ? <Mandate listing={listing} /> : null}
            <Overview listing={listing} />
            {pkg && uid && !dueBill ? (
              <section aria-labelledby="package-heading" className={`mt-5 ${panelClass}`}>
                <h2 id="package-heading" className="mb-3 text-lg font-semibold text-slate-900 dark:text-white">Package and payment</h2>
                <PaymentPanel data={pkg} uid={uid} onChanged={payments.reload} />
              </section>
            ) : null}
          </>
        ) : null}
        {tab === "performance" ? <Performance listing={listing} from={pipeline ? "agent" : "seller"} uid={uid ?? null} enquiryDates={enquiries.map((e) => e.createdAt)} enquiriesReady={inbox.state === "ready"} /> : null}
        {tab === "enquiries" ? (
          <>
            {inbox.state === "ready" && enquiries.length > 0 ? <ReplyTimes enquiries={enquiries} /> : null}
            {pipeline && inbox.state === "ready" && enquiries.length > 0 ? <Funnel enquiries={enquiries} /> : null}
            <section className={panelClass} aria-label="Enquiries on this listing">
              <EnquiryList
                {...inbox}
                stages={pipeline ? "pipeline" : "simple"}
                items={enquiries}
                emptyMessage="No enquiries on this listing yet."
              />
            </section>
          </>
        ) : null}
      </div>
    </>
  );
}

/**
 * How far this listing's buyers got: enquiries → viewing → offer → won, as
 * plain bars against the number of enquiries (dataviz: one series, labelled
 * values, no axis needed; the table is the accessible form).
 */
function Funnel({ enquiries }: { enquiries: SellerInquiry[] }) {
  const total = enquiries.length;
  const count = (stages: readonly string[]) => enquiries.filter((item) => stages.includes(asStage(item.status))).length;
  const rows: [string, number][] = [
    ["Enquiries", total],
    ["Viewing or later", count(REACHED_VIEWING)],
    ["Offer or later", count(REACHED_OFFER)],
    ["Won", count(["won"])],
  ];
  return (
    <section aria-labelledby="funnel-heading" className={`mb-6 ${panelClass}`}>
      <h2 id="funnel-heading" className="text-lg font-semibold text-slate-900 dark:text-white">How far buyers got</h2>
      <table className="mt-4 w-full border-separate border-spacing-y-2 text-sm">
        <caption className="sr-only">Enquiries on this listing by the furthest stage reached</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Stage</th>
            <th scope="col">Buyers</th>
            <th scope="col">Share of enquiries</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => {
            const share = total ? Math.round((value / total) * 100) : 0;
            return (
              <tr key={label}>
                <th scope="row" className="whitespace-nowrap pr-4 text-left font-medium text-slate-700 dark:text-slate-300">{label}</th>
                <td className="w-full">
                  <div className="h-3 rounded-full bg-[var(--dash-track)]">
                    <div className="h-3 rounded-full bg-[var(--dash-d1)]" style={{ width: `${share}%` }} />
                  </div>
                </td>
                <td className="whitespace-nowrap pl-4 text-right tabular-nums text-slate-900 dark:text-white">
                  <span className="font-semibold">{value}</span>
                  <span className="text-slate-600 dark:text-slate-400"> · {share}%</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
        Counted from each enquiry&rsquo;s current stage. A lost enquiry counts only as an enquiry, because we don&rsquo;t record how far it got.
      </p>
    </section>
  );
}

function Overview({ listing }: { listing: SellerListing }) {
  const facts: [string, string][] = [
    ["Price", listing.price],
    ["Type", `${listing.type ?? "–"} · ${listing.listingType === "rent" ? "To rent" : "For sale"}`],
    ["Bedrooms", String(listing.beds ?? "–")],
    ["Bathrooms", String(listing.baths ?? "–")],
    ["Floor size", listing.floorSizeSqm ? `${formatNumber(listing.floorSizeSqm)} m²` : "Not given"],
    ["Erf size", listing.erfSizeSqm ? `${formatNumber(listing.erfSizeSqm)} m²` : "Not given"],
    ["Filed", listing.createdAt ? formatDate(listing.createdAt) : "–"],
    ["Published", listing.publishedAt ? formatDate(listing.publishedAt) : "Not yet"],
  ];
  return (
    <section className={panelClass} aria-label="Listing details">
      {/* While the listing is in review the status box at the top quotes the note. */}
      {listing.moderationFeedback && !reviewWords(listing.status, listing.moderationFeedback) ? (
        <p className="mb-4 rounded-control border border-[var(--dash-line-2)] border-l-[3px] border-l-[var(--dash-accent)] bg-[var(--dash-accent-soft)] p-3.5 text-sm text-[var(--dash-accent-ink)]">
          Moderator&rsquo;s note: &ldquo;{listing.moderationFeedback}&rdquo;
        </p>
      ) : null}
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-[var(--dash-line)] pb-2 text-sm">
            <dt className="text-slate-600 dark:text-slate-400">{k}</dt>
            <dd className="text-right font-semibold text-slate-900 dark:text-white">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Performance({
  listing,
  from,
  uid,
  enquiryDates,
  enquiriesReady,
}: {
  listing: SellerListing;
  /** Which portal the editor returns to. */
  from: "agent" | "seller";
  uid: string | null;
  enquiryDates: (Date | null)[];
  enquiriesReady: boolean;
}) {
  const [stats, setStats] = useState<{ rows: DayStats[] } | { failed: true } | null>(null);
  const [comparison, setComparison] = useState<AreaComparison | { failed: true } | null>(null);
  const [now] = useState(() => Date.now());
  const [showTable, setShowTable] = useState(false);
  const days = lastDays(DAYS, now);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    getListingStats(uid, listing.id, days[0])
      .then((rows) => !cancelled && setStats({ rows }))
      .catch((error) => {
        console.error("Could not load this listing's statistics:", error);
        if (!cancelled) setStats({ failed: true });
      });
    getLiveComparables()
      .then((all) => !cancelled && setComparison(compareWithArea(listing, all)))
      .catch((error) => {
        console.error("Could not load comparable listings:", error);
        if (!cancelled) setComparison({ failed: true });
      });
    return () => {
      cancelled = true;
    };
    // days[0] is fixed for this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, listing.id]);

  const series = stats && "rows" in stats ? seriesFor(stats.rows, days) : null;
  const enquiriesByDay = new Map<string, number>();
  for (const at of enquiryDates) {
    if (!at) continue;
    const day = sastDay(at);
    enquiriesByDay.set(day, (enquiriesByDay.get(day) ?? 0) + 1);
  }
  const totals = series ? sumStats(series) : null;
  const enquiries30 = days.reduce((sum, d) => sum + (enquiriesByDay.get(d) ?? 0), 0);
  const { score, items: scoreItems } = listingScore(scoreInputOf(listing));
  const canEdit = !CLOSED_LISTING_STATUSES.includes(listing.status);
  const countingNote = days[0] < COUNTING_SINCE ? `Views, saves and phone and WhatsApp taps are counted from ${formatDate(`${COUNTING_SINCE}T12:00:00Z`)}.` : null;

  const tiles: { label: string; total: number | null; points: { day: string; value: number }[] | null }[] = [
    { label: "Views", total: totals?.views ?? null, points: series?.map((r) => ({ day: r.date, value: r.views })) ?? null },
    { label: "Saves", total: totals?.saves ?? null, points: series?.map((r) => ({ day: r.date, value: r.saves })) ?? null },
    { label: "Phone and WhatsApp taps", total: totals?.contactClicks ?? null, points: series?.map((r) => ({ day: r.date, value: r.contactClicks })) ?? null },
    {
      label: "Enquiries",
      total: enquiriesReady ? enquiries30 : null,
      points: enquiriesReady ? days.map((d) => ({ day: d, value: enquiriesByDay.get(d) ?? 0 })) : null,
    },
  ];
  const per100 = totals && totals.views > 0 && enquiriesReady ? (enquiries30 / totals.views) * 100 : null;

  return (
    <div className="space-y-6">
      <section aria-labelledby="activity-heading" className={panelClass}>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="activity-heading" className="text-xl font-semibold text-slate-900 dark:text-white">Last {DAYS} days</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {per100 !== null ? (
              <>
                <span className="font-semibold text-slate-900 dark:text-white">{per100.toFixed(1)}</span> enquiries per 100 views
                {totals && totals.views < 50 ? " (few views yet, so this moves a lot)" : ""}
              </>
            ) : (
              "Enquiries per 100 views appear once the listing has views."
            )}
          </p>
        </div>
        {stats && "failed" in stats ? (
          <p role="alert" className={`mb-4 ${errorBoxClass}`}>Views, saves and phone and WhatsApp taps couldn&rsquo;t be loaded. Check your connection and refresh the page.</p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-2xl border border-[var(--dash-line)] bg-[var(--dash-card-2)] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-400">{tile.label}</p>
              <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">{tile.total === null ? "–" : formatNumber(tile.total)}</p>
              {tile.points ? (
                // Week on week (tracker 2.22): the last 7 days against the 7 before.
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{weekChangeWords(weekOnWeek(tile.points.map((p) => p.value)) ?? { thisWeek: 0, lastWeek: 0 })}</p>
              ) : null}
              <div className="mt-2">
                {tile.points ? (
                  <Sparkline label={tile.label} points={tile.points} formatDay={shortDay} />
                ) : (
                  <div aria-hidden="true" className="h-14 animate-pulse rounded bg-[var(--dash-track)] motion-reduce:animate-none" />
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-400">
          <span>
            {countingNote ?? "Counts are anonymous: who viewed is never recorded."} {VIEW_NOTE}
          </span>
          <button type="button" aria-expanded={showTable} onClick={() => setShowTable((v) => !v)} className={`cursor-pointer ${linkClass}`}>
            {showTable ? "Hide daily figures" : "Show daily figures"}
          </button>
        </div>
        {showTable && series ? (
          <div className="mt-3 max-h-80 overflow-auto rounded-control border border-[var(--dash-line)]">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="sticky top-0 bg-[var(--dash-card-2)] text-xs uppercase tracking-wider text-slate-600 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-3 py-2">Day</th>
                  <th scope="col" className="px-3 py-2 text-right">Views</th>
                  <th scope="col" className="px-3 py-2 text-right">Saves</th>
                  <th scope="col" className="px-3 py-2 text-right">Phone and WhatsApp taps</th>
                  <th scope="col" className="px-3 py-2 text-right">Enquiries</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dash-line)]">
                {[...series].reverse().map((row) => (
                  <tr key={row.date}>
                    <td className="px-3 py-1.5">{shortDay(row.date)}</td>
                    <td className="px-3 py-1.5 text-right">{formatNumber(row.views)}</td>
                    <td className="px-3 py-1.5 text-right">{formatNumber(row.saves)}</td>
                    <td className="px-3 py-1.5 text-right">{formatNumber(row.contactClicks)}</td>
                    <td className="px-3 py-1.5 text-right">{enquiriesByDay.get(row.date) ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <Demand listingId={listing.id} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="area-heading" className={panelClass}>
          <h2 id="area-heading" className="mb-3 text-xl font-semibold text-slate-900 dark:text-white">Price against the area</h2>
          <AreaComparisonView comparison={comparison} listing={listing} />
        </section>
        <section aria-labelledby="health-heading" className={panelClass}>
          <h2 id="health-heading" className="mb-1 flex items-baseline justify-between gap-3 text-xl font-semibold text-slate-900 dark:text-white">
            Listing score{" "}
            <span className="tabular-nums">
              {score}
              <span className="text-sm font-normal text-slate-500 dark:text-slate-400"> / 100</span>
            </span>
          </h2>
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">The same score shows in your listings and to Dynasty&rsquo;s moderators.</p>
          <ul className="space-y-2">
            {scoreItems.map((item) => (
              <li key={item.key} className="flex items-start gap-3 text-sm">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    item.done ? "border-[var(--dash-d1)] bg-[var(--dash-d1)] text-white dark:text-[#0b0e0f]" : "border-[var(--dash-line-2)]"
                  }`}
                >
                  {item.done ? <CheckIcon className="h-3 w-3" /> : null}
                </span>
                <span>
                  <span className="font-semibold text-slate-900 dark:text-white">{item.label}</span>{" "}
                  <span className="tabular-nums text-slate-500 dark:text-slate-400">{item.done ? `${item.points}` : `+${item.points}`}</span>
                  <span className="sr-only">{item.done ? " points (done)" : " points to gain (to do)"}</span>
                  {!item.done ? <span className="block text-slate-600 dark:text-slate-400">{item.tip}</span> : null}
                  {!item.done && canEdit ? (
                    <Link href={`/seller/listings/${listing.id}/edit?from=${from}&fix=${item.key}`} className={`${linkClass} mt-1 inline-block`}>
                      {SCORE_FIX[item.key].label}
                    </Link>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/**
 * Where the listing stands in review, in plain words (tracker 2.22). The
 * moderator's note is quoted here too, so it is seen without opening Overview.
 */
function ReviewStatus({ listing, from, children }: { listing: SellerListing; from: "agent" | "seller"; children?: React.ReactNode }) {
  const words = reviewWords(listing.status, listing.moderationFeedback, listing);
  if (!words) return null;
  const box =
    words.tone === "attention"
      ? attentionBoxClass
      : "rounded-control border border-[var(--dash-line)] bg-[var(--dash-card)] p-3.5 text-sm text-slate-800 dark:text-slate-200";
  return (
    <section aria-labelledby="review-heading" className={`mb-5 ${box}`}>
      <h2 id="review-heading" className="font-semibold">{words.title}</h2>
      <p className="mt-1">{words.detail}</p>
      {listing.moderationFeedback && words.quoteNote ? (
        <p className="mt-2">
          Moderator&rsquo;s note: &ldquo;{listing.moderationFeedback}&rdquo;
        </p>
      ) : null}
      {words.edit && !CLOSED_LISTING_STATUSES.includes(listing.status) ? (
        <Link href={`/seller/listings/${listing.id}/edit?from=${from}`} className={`${linkClass} mt-2 inline-block`}>
          Edit the listing
        </Link>
      ) : null}
      {children}
    </section>
  );
}

/**
 * "Buyers looking for a home like yours" (tracker 2.22): matching saved
 * searches, saves, and who a 5% price cut would reach. Counts only, worked
 * out on the server (other people's searches are never sent to the browser).
 */
function Demand({ listingId }: { listingId: string }) {
  const [demand, setDemand] = useState<ListingDemand | { failed: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    accountApi<{ demand: ListingDemand }>(`/api/listings/${listingId}/insights`)
      .then(({ demand }) => !cancelled && setDemand(demand))
      .catch((error: Error) => !cancelled && setDemand({ failed: error.message }));
    return () => {
      cancelled = true;
    };
  }, [listingId]);

  return (
    <section aria-labelledby="demand-heading" className={panelClass}>
      <h2 id="demand-heading" className="mb-3 text-xl font-semibold text-slate-900 dark:text-white">Buyers looking for a home like yours</h2>
      {!demand ? (
        <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Counting…</p>
      ) : "failed" in demand ? (
        <p role="alert" className={errorBoxClass}>These figures couldn&rsquo;t be loaded: {demand.failed}</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { label: "Saved searches it matches", value: demand.searchers, atMost: false },
              { label: "Saved this home", value: demand.savers, atMost: false },
              { label: `Would hear of a ${demand.cutPercent}% price cut`, value: demand.priceCutAudience, atMost: true },
            ].map(({ label, value, atMost }) => (
              <div key={label} className="rounded-2xl border border-[var(--dash-line)] bg-[var(--dash-card-2)] p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-400">{label}</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatNumber(value)}{" "}
                  <span className="text-sm font-normal text-slate-600 dark:text-slate-400">
                    {value === 1 ? "person" : "people"}
                    {atMost ? ", at most" : ""}
                  </span>
                </p>
              </div>
            ))}
          </div>
          <ul className="mt-4 space-y-1 text-sm text-slate-700 dark:text-slate-300">
            {demandSentences(demand).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
            Counts only: who saved a search or a home is never shown. A price cut is e-mailed the night after it is saved, to people who saved the home or have a matching search with alerts on, unless they turned those e-mails off.
          </p>
        </>
      )}
    </section>
  );
}

/** This listing's first-reply time and what is waiting (tracker 2.22, enquiry pipeline). */
function ReplyTimes({ enquiries }: { enquiries: SellerInquiry[] }) {
  const [now] = useState(() => Date.now());
  const reply = medianReplyMs(enquiries, now, 365);
  const waiting = enquiries.filter((e) => asStage(e.status) === "new" && e.createdAt && now - e.createdAt.getTime() > 24 * 60 * 60 * 1000).length;
  return (
    <p className={`mb-4 ${waiting ? attentionBoxClass : "rounded-control border border-[var(--dash-line)] bg-[var(--dash-card)] p-3.5 text-sm text-slate-800 dark:text-slate-200"}`}>
      {reply ? (
        <>
          First reply: <strong>{formatAge(new Date(0), reply.ms)}</strong> (median of {reply.count} {reply.count === 1 ? "enquiry" : "enquiries"}).{" "}
        </>
      ) : (
        "No reply time recorded yet: it is measured from when an enquiry is first moved on from New. "
      )}
      {waiting ? (
        <strong>
          {waiting} {waiting === 1 ? "enquiry has" : "enquiries have"} waited more than a day for a reply.
        </strong>
      ) : (
        "Nothing has waited more than a day."
      )}{" "}
      Buyers who hear back within a day are far more likely to view the home.
    </p>
  );
}

function AreaComparisonView({ comparison, listing }: { comparison: AreaComparison | { failed: true } | null; listing: SellerListing }) {
  if (!comparison) return <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Comparing…</p>;
  if ("failed" in comparison) return <p role="alert" className={errorBoxClass}>Comparable listings couldn&rsquo;t be loaded.</p>;
  if (comparison.basis === "none") {
    return <p className="text-sm text-slate-600 dark:text-slate-300">{comparison.reason}</p>;
  }
  const unit = comparison.metric === "perSqm" ? " per m²" : "";
  const above = comparison.deltaPct > 0;
  const same = Math.abs(comparison.deltaPct) < 5;
  const area = comparison.area.replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <div className="text-sm text-slate-700 dark:text-slate-300">
      <p className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
        {same ? "In line" : `${Math.abs(comparison.deltaPct)}% ${above ? "above" : "below"}`}
      </p>
      <p className="mt-1">
        This listing asks R {formatNumber(comparison.mine)}{unit}; the median of {comparison.count} live{" "}
        {listing.type?.toLowerCase() ?? "home"} {listing.listingType === "rent" ? "rentals" : "listings"} in {area}{" "}
        ({comparison.basis === "suburb" ? "suburb" : "city"}) is R {formatNumber(comparison.median)}{unit}.
      </p>
      <p className="mt-2 text-slate-600 dark:text-slate-400">Asking prices on Dynasty only, not sale prices and not a valuation.</p>
    </div>
  );
}

/**
 * The agent's mandate on this listing (PLAN.md F3, Phase F): sole or open, and
 * the day the seller signed the mandatory disclosure form. Self-attested; no
 * document is stored. A listing without both shows in "Needs you today".
 */
function Mandate({ listing }: { listing: SellerListing }) {
  const [saved, setSaved] = useState<{ mandateType?: MandateType; disclosureSignedOn?: string }>({
    mandateType: listing.mandateType,
    disclosureSignedOn: listing.disclosureSignedOn,
  });
  const complete = Boolean(saved.mandateType && saved.disclosureSignedOn);
  const [editing, setEditing] = useState(!complete);
  const [type, setType] = useState<MandateType | "">(saved.mandateType ?? "");
  const [signed, setSigned] = useState(saved.disclosureSignedOn ?? "");
  const [errors, setErrors] = useState<{ type?: string; signed?: string }>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [today] = useState(() => sastToday());
  const dateId = useId();
  const typeName = useId();

  function dateError(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Choose the day the seller signed the disclosure form.";
    return value > today ? "The signing date can't be in the future." : "";
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const found = { type: type ? "" : "Choose the mandate you hold.", signed: dateError(signed) };
    setErrors({ type: found.type || undefined, signed: found.signed || undefined });
    if (found.type || found.signed || !type) return;
    setSaving(true);
    setSaveError(null);
    try {
      await setListingMandate(listing.id, { mandateType: type, disclosureSignedOn: signed });
      setSaved({ mandateType: type, disclosureSignedOn: signed });
      setEditing(false);
    } catch (error) {
      console.error("Could not save the mandate:", error);
      setSaveError("The mandate wasn't saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="mandate-heading" className={`mb-5 ${panelClass}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="mandate-heading" className="text-xl font-semibold text-slate-900 dark:text-white">Mandate</h2>
        {!editing ? (
          <button type="button" onClick={() => setEditing(true)} className={`text-sm ${linkClass}`}>Change</button>
        ) : null}
      </div>
      {!editing && complete ? (
        <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-white">{MANDATE_LABEL[saved.mandateType!]}</span>
          {" · "}Disclosure form signed {formatDate(`${saved.disclosureSignedOn}T12:00:00Z`)}
        </p>
      ) : (
        <form noValidate onSubmit={save} className="mt-3 grid gap-4 sm:grid-cols-2">
          <fieldset aria-describedby={errors.type ? `${typeName}-error` : undefined}>
            <legend className="mb-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200">Mandate held</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {(["sole", "open"] as MandateType[]).map((value) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                  <input
                    type="radio"
                    name={typeName}
                    value={value}
                    checked={type === value}
                    onChange={() => {
                      setType(value);
                      setErrors((prev) => ({ ...prev, type: undefined }));
                    }}
                    className="h-4 w-4 accent-[var(--dash-d1)]"
                  />
                  {MANDATE_LABEL[value]}
                </label>
              ))}
            </div>
            {errors.type ? <p id={`${typeName}-error`} className="mt-1 text-sm text-rose-700 dark:text-rose-300">{errors.type}</p> : null}
          </fieldset>
          <div>
            <label htmlFor={dateId} className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-200">Disclosure form signed on</label>
            <input
              id={dateId}
              type="date"
              max={today}
              value={signed}
              onChange={(e) => {
                setSigned(e.target.value);
                if (errors.signed) setErrors((prev) => ({ ...prev, signed: undefined }));
              }}
              onBlur={(e) => setErrors((prev) => ({ ...prev, signed: dateError(e.target.value) || undefined }))}
              aria-invalid={errors.signed ? true : undefined}
              aria-describedby={errors.signed ? `${dateId}-error` : undefined}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[var(--dash-d1)] focus:outline-none aria-[invalid=true]:border-rose-500 dark:border-white/10 dark:bg-surface-ink dark:text-white"
            />
            {errors.signed ? <p id={`${dateId}-error`} className="mt-1 text-sm text-rose-700 dark:text-rose-300">{errors.signed}</p> : null}
          </div>
          <div className="sm:col-span-2">
            {saveError ? <p role="alert" className={`mb-3 ${errorBoxClass}`}>{saveError}</p> : null}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? "Saving…" : "Save mandate"}</button>
              {complete ? (
                <button type="button" onClick={() => setEditing(false)} className={secondaryButtonClass}>Cancel</button>
              ) : null}
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
