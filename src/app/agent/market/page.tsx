"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import CustomSelect from "@/components/custom-select";
import { PriceStrip } from "@/components/charts/price-strip";
import {
  DashCard,
  errorBoxClass,
  linkClass,
  PageHeading,
  panelClass,
  SummaryStrip,
  tableFrameClass,
  tableHeadClass,
  tableRowClass,
} from "@/components/dashboard-ui";
import PrintButton from "@/components/print-button";
import { RecentSales } from "@/components/recent-sales";
import { formatDate, formatNumber } from "@/lib/formatters";
import { getLiveComparables, marketSnapshot, MIN_COMPARABLES, type Comparable } from "@/lib/listing-insights";

// Pattern 9 — Analytics, report-runner subtype (docs/dashboards/PLAN.md,
// Phase E). Price snapshot for a listing appointment: choose sale or rent, a
// home type and an area, and read the asking prices of live Dynasty listings
// there. Parameters and results stay on one page; print is the export.
// Only listings stored in Firestore count — never the sample catalogue — and
// nothing is shown from fewer than MIN_COMPARABLES homes.

const ANY = "any";
const title = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

export default function MarketSnapshotPage() {
  const [all, setAll] = useState<Comparable[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [listingType, setListingType] = useState<"sale" | "rent">("sale");
  const [type, setType] = useState(ANY);
  const [area, setArea] = useState(ANY);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    getLiveComparables()
      .then((rows) => !cancelled && setAll(rows))
      .catch((error) => {
        console.error("Price snapshot load failed:", error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pool = (all ?? []).filter((c) => c.listingType === listingType && c.price > 0);
  const types = Array.from(new Set(pool.map((c) => c.type).filter(Boolean))).sort();
  const ofType = pool.filter((c) => type === ANY || c.type === type);
  // Areas: suburbs and cities, each with its count, largest first.
  const areaCounts = new Map<string, number>();
  for (const c of ofType) {
    if (c.suburb) areaCounts.set(`s:${c.suburb}`, (areaCounts.get(`s:${c.suburb}`) ?? 0) + 1);
    if (c.city) areaCounts.set(`c:${c.city}`, (areaCounts.get(`c:${c.city}`) ?? 0) + 1);
  }
  const areaOptions = [...areaCounts.entries()].sort((a, b) => b[1] - a[1]);
  const rows = ofType.filter((c) => {
    if (area === ANY) return true;
    const [kind, name] = [area.slice(0, 1), area.slice(2)];
    return kind === "s" ? c.suburb === name : c.city === name;
  });
  const snapshot = rows.length >= MIN_COMPARABLES ? marketSnapshot(rows) : null;
  const areaLabel = area === ANY ? "All areas" : `${title(area.slice(2))} (${area.startsWith("s:") ? "suburb" : "city"})`;
  const typeLabel = type === ANY ? "All home types" : title(type);
  // No-break spaces: "R" alone at the end of a line read as a broken amount.
  const rand = (n: number) => `R\u00a0${formatNumber(n)}`;
  // "R 2.8m" / "R 12k": short enough for a range in one line.
  const short = (n: number) =>
    n >= 1_000_000 ? `R\u00a0${Number((n / 1_000_000).toFixed(2))}m` : n >= 10_000 ? `R\u00a0${Math.round(n / 1000)}k` : rand(n);

  return (
    <>
      <PageHeading
        title="Price snapshot"
        description="Asking prices of live Dynasty listings and the prices recorded when homes sold, for an area and home type, to take to a listing appointment. Not a valuation."
        action={<PrintButton label="Print or save as PDF" title="Print this price snapshot or save it as a PDF" />}
      />

      <div className="no-print mb-6 flex flex-wrap items-end gap-3">
        <CustomSelect
          label="For"
          value={listingType}
          onChange={(v) => { setListingType(v === "rent" ? "rent" : "sale"); setType(ANY); setArea(ANY); }}
          options={[{ value: "sale", label: "For sale" }, { value: "rent", label: "To rent" }]}
          className="w-40"
        />
        <CustomSelect
          label="Home type"
          value={type}
          onChange={(v) => { setType(v); setArea(ANY); }}
          options={[{ value: ANY, label: "All home types" }, ...types.map((t) => ({ value: t, label: title(t) }))]}
          className="w-48"
        />
        <CustomSelect
          label="Area"
          value={area}
          onChange={setArea}
          searchable
          options={[
            { value: ANY, label: "All areas" },
            ...areaOptions.map(([key, n]) => ({ value: key, label: title(key.slice(2)), sublabel: `${key.startsWith("s:") ? "Suburb" : "City"} · ${n} live` })),
          ]}
          className="w-64"
        />
      </div>

      {/* Printed heading: what the figures are for. */}
      <p className="print-only mb-4 text-sm">
        {listingType === "rent" ? "To rent" : "For sale"} · {typeLabel} · {areaLabel} · {formatDate(now)}
      </p>

      {failed ? (
        <p role="alert" className={errorBoxClass}>Live listings couldn&rsquo;t be loaded. Check your connection and refresh the page.</p>
      ) : !all ? (
        <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Loading live listings…</p>
      ) : !snapshot ? (
        <section className={panelClass}>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {rows.length} live {rows.length === 1 ? "listing matches" : "listings match"}; at least {MIN_COMPARABLES} are needed before a median means anything.
            {area !== ANY || type !== ANY ? " Try a wider area or all home types." : " Dynasty does not have enough live listings for this yet."}
          </p>
        </section>
      ) : (
        <>
          <SummaryStrip
            label="Figures"
            items={[
              { label: "Median asking price", value: rand(snapshot.median), note: `${snapshot.count} live listings`, tone: "accent" },
              {
                label: "Middle half",
                value: snapshot.quartiles ? `${short(snapshot.quartiles.p25)} – ${short(snapshot.quartiles.p75)}` : "–",
                note: snapshot.quartiles ? "25th to 75th percentile" : "Needs 8 or more listings",
              },
              { label: "Range", value: `${short(snapshot.min)} – ${short(snapshot.max)}`, note: "Lowest to highest" },
              {
                label: "Median per m²",
                value: snapshot.perSqm ? rand(snapshot.perSqm.median) : "–",
                note: snapshot.perSqm ? `${snapshot.perSqm.count} listings give a floor size` : `Fewer than ${MIN_COMPARABLES} give a floor size`,
              },
            ]}
          />

          <DashCard title="Where the asking prices sit" aside={`${typeLabel} · ${areaLabel}`} className="mb-6">
            <PriceStrip
              prices={rows.map((c) => c.price)}
              median={snapshot.median}
              quartiles={snapshot.quartiles}
              format={rand}
              label={`Asking prices of ${rows.length} live listings from ${rand(snapshot.min)} to ${rand(snapshot.max)}, median ${rand(snapshot.median)}.`}
            />
          </DashCard>

          <section aria-labelledby="comparables-heading" className={tableFrameClass}>
            <h2 id="comparables-heading" className="px-5 pb-3 pt-5 text-base font-semibold text-slate-900 dark:text-white">The {rows.length} listings</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm tabular-nums">
                <thead className={`${tableHeadClass} border-t`}>
                  <tr>
                    <th scope="col" className="px-5 py-2.5">Listing</th>
                    <th scope="col" className="px-4 py-2.5">Type</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Asking price</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Floor size</th>
                    <th scope="col" className="px-5 py-2.5 text-right">Per m²</th>
                  </tr>
                </thead>
                <tbody className="text-slate-700 dark:text-slate-300">
                  {[...rows].sort((a, b) => a.price - b.price).map((c) => (
                    <tr key={c.id} className={tableRowClass}>
                      <td className="px-5 py-2.5">
                        <Link href={`/property/${c.id}`} className={linkClass}>{c.title}</Link>
                        <span className="block text-xs text-slate-600 dark:text-slate-400">{c.location}{c.status === "Under offer" ? " · Under offer" : ""}</span>
                      </td>
                      <td className="px-4 py-2.5">{title(c.type)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900 dark:text-white">{rand(c.price)}</td>
                      <td className="px-4 py-2.5 text-right">{c.floorSizeSqm ? `${formatNumber(c.floorSizeSqm)} m²` : "–"}</td>
                      <td className="px-5 py-2.5 text-right">{c.floorSizeSqm ? rand(c.price / c.floorSizeSqm) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <p className="mt-4 text-xs text-slate-600 dark:text-slate-400">
            Source: listings published on Dynasty Estates, {formatDate(now)}. Asking prices of live listings; prices recorded when homes sold are below.
          </p>
        </>
      )}

      {/* Sold prices recorded on Dynasty (lib/sales.ts), same filters. */}
      <section aria-labelledby="sold-heading" className="mt-8">
        <h2 id="sold-heading" className="mb-3 text-xl font-semibold text-slate-900 dark:text-white">
          {listingType === "rent" ? "Recorded rentals" : "Recorded sales"}
        </h2>
        <RecentSales
          kind={listingType === "rent" ? "rental" : "sale"}
          area={area === ANY ? "" : area.slice(2)}
          type={type === ANY ? "" : type}
          areaLabel={areaLabel}
        />
      </section>
    </>
  );
}
