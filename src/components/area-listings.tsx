"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import CustomSelect from "@/components/custom-select";
import { FilterSlidersIcon } from "@/components/icons";
import PropertyCompactTable from "@/components/property-compact-table";
import PropertyGridCard from "@/components/property-grid-card";
import PropertyListCard from "@/components/property-list-card";
import PropertySplitMapView from "@/components/property-split-map-view";
import ViewSwitch, { type ViewMode } from "@/components/view-switch";
import type { PropertyRecord } from "@/lib/property-data";
import { LG_QUERY, useMediaQuery } from "@/lib/use-media-query";

const ALL_TYPES = "All";
const ANY_BEDS = "Any";
/** The order types are offered in; any other type follows alphabetically (as on the home page). */
const TYPE_ORDER = ["House", "Villa", "Estate Home", "Apartment", "Penthouse", "Townhouse"];
const typeRank = (type: string) => TYPE_ORDER.indexOf(type) + 1 || TYPE_ORDER.length + 1;

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Lowest price" },
  { value: "price_desc", label: "Highest price" },
  { value: "beds_desc", label: "Most bedrooms" },
];

type Props = {
  /** The homes on this page: already one side (sale or rent) and one area. */
  properties: PropertyRecord[];
  intent: "buy" | "rent";
  /** Passed on to /search by "More filters", so the full search opens on the same area. */
  province?: string;
  city?: string;
  /** Grid tiles' title tag: h2 under a city page's own h1, h3 under the national and province pages' section heading. */
  headingLevel?: "h2" | "h3";
};

/**
 * The homes on /for-sale, /to-rent and their province and city pages, with
 * the same controls as the home page and /search: view switch on the left,
 * then property type, bedrooms and sort (owner, 18 Dec 2026: those pages had
 * no way to narrow, order or map their homes). "More filters" carries the
 * choices to /search, which has price, features and the rest.
 *
 * Local state, like the home feed: these pages are rebuilt every five minutes
 * (ISR), and reading the query string would make them render per request.
 */
export default function AreaListings({ properties, intent, province, city, headingLevel = "h3" }: Props) {
  const [chosenType, setChosenType] = useState(ALL_TYPES);
  const [beds, setBeds] = useState(ANY_BEDS);
  const [sortBy, setSortBy] = useState("newest");
  // List by default everywhere (owner, 25 Nov), as on the home page and /search.
  const [selectedView, setViewMode] = useState<ViewMode>("list");

  // Phones get List and Map; Grid and Table are desktop-only (see ViewSwitch).
  const isDesktop = useMediaQuery(LG_QUERY, true);
  const viewMode: ViewMode = isDesktop || selectedView === "map" ? selectedView : "list";

  // Only types and bedroom counts that some home here has, so no choice leads to an empty page.
  const availableTypes = useMemo(
    () =>
      [...new Set<string>(properties.map((p) => p.type).filter(Boolean))].sort(
        (a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b),
      ),
    [properties],
  );
  const maxBeds = Math.min(5, Math.max(0, ...properties.map((p) => p.beds || 0)));
  const bedOptions = [
    { value: ANY_BEDS, label: "Any bedrooms" },
    ...Array.from({ length: maxBeds }, (_, i) => ({ value: String(i + 1), label: `${i + 1}+ bedrooms` })),
  ];

  const activeType = availableTypes.includes(chosenType) ? chosenType : ALL_TYPES;
  const activeBeds = beds !== ANY_BEDS && Number(beds) <= maxBeds ? beds : ANY_BEDS;
  const hasFilters = activeType !== ALL_TYPES || activeBeds !== ANY_BEDS;

  const shown = useMemo(() => {
    const list = properties.filter(
      (p) =>
        (activeType === ALL_TYPES || p.type === activeType) &&
        (activeBeds === ANY_BEDS || (p.beds || 0) >= Number(activeBeds)),
    );
    // "Newest" keeps the catalogue's own order, as /search does.
    if (sortBy === "price_asc") list.sort((a, b) => a.numericPrice - b.numericPrice);
    else if (sortBy === "price_desc") list.sort((a, b) => b.numericPrice - a.numericPrice);
    else if (sortBy === "beds_desc") list.sort((a, b) => b.beds - a.beds);
    return list;
  }, [properties, activeType, activeBeds, sortBy]);

  const searchParams = new URLSearchParams({ intent });
  if (province) searchParams.set("province", province);
  if (city) searchParams.set("city", city);
  if (activeType !== ALL_TYPES) searchParams.set("type", activeType);
  if (activeBeds !== ANY_BEDS) searchParams.set("beds", activeBeds);
  if (sortBy !== "newest") searchParams.set("sort", sortBy);
  const moreFiltersHref = `/search?${searchParams.toString()}`;

  function clearFilters() {
    setChosenType(ALL_TYPES);
    setBeds(ANY_BEDS);
  }

  const noun = intent === "rent" ? "homes to rent" : "homes for sale";

  // Nothing to narrow: no toolbar. (The province and city pages show their own empty state instead.)
  if (properties.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-600 dark:border-white/10 dark:text-slate-400">
        No {noun} at the moment.
      </div>
    );
  }

  return (
    <div>
      {/* The /search results line: view switch left, sort and More filters
          right. The two filters sit between them from `xl`, where all of it
          fits on one line; below that they take their own row underneath. */}
      <div className="flex flex-wrap items-center gap-2 lg:gap-3">
        <ViewSwitch value={viewMode} onChange={setViewMode} />
        <span aria-hidden="true" className="flex-1" />
        <div className="order-last flex w-full min-w-0 items-center gap-2 lg:gap-3 xl:order-none xl:w-auto">
          {availableTypes.length > 1 && (
            <CustomSelect
              value={activeType}
              onChange={setChosenType}
              // "All types": "All property types" was cut off beside the bedrooms select on a 375px phone.
              options={[{ value: ALL_TYPES, label: "All types" }, ...availableTypes]}
              ariaLabel={`Property type: ${activeType === ALL_TYPES ? "all" : activeType}`}
              active={activeType !== ALL_TYPES}
              align="right"
              menuClassName="[&>div]:max-h-none"
              className="min-w-0 flex-1 sm:h-11 sm:w-[12.5rem] sm:flex-none"
            />
          )}
          {/* Only when the homes here differ in bedrooms; otherwise no choice would narrow anything. */}
          {new Set(properties.map((p) => Math.min(maxBeds, p.beds || 0))).size > 1 && (
            <CustomSelect
              value={activeBeds}
              onChange={setBeds}
              options={bedOptions}
              ariaLabel={`Bedrooms: ${activeBeds === ANY_BEDS ? "any" : `${activeBeds} or more`}`}
              active={activeBeds !== ANY_BEDS}
              align="right"
              menuClassName="[&>div]:max-h-none"
              className="min-w-0 flex-1 sm:h-11 sm:w-[10.5rem] sm:flex-none"
            />
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span aria-hidden="true" className="hidden text-xs font-semibold text-slate-600 xl:inline dark:text-slate-400">
            Sort by
          </span>
          <CustomSelect
            value={sortBy}
            onChange={setSortBy}
            options={SORT_OPTIONS}
            ariaLabel="Sort listings"
            align="right"
            className="w-[9.25rem] sm:h-11 sm:w-[11rem]"
          />
          {/* Same frame as the view switch beside it: a list control, not a call to action. */}
          <Link
            href={moreFiltersHref}
            aria-label="More filters: price, features and more, in the full search"
            title="More filters"
            className="tap-44 relative inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition-colors hover:border-emerald-400 hover:text-emerald-950 dark:border-white/10 dark:bg-[#0c181a] dark:text-slate-200 dark:hover:border-emerald-500/40 dark:hover:text-white"
          >
            <FilterSlidersIcon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">More filters</span>
          </Link>
        </div>
      </div>

      {/* Counts stay hidden on screen while the catalogue is new (owner, 29 Nov 2026); screen readers still hear a change. */}
      <p aria-live="polite" className="sr-only">
        {`${shown.length} ${shown.length === 1 ? "home" : "homes"}`}
      </p>

      {shown.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-white/10">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No {noun} here match those filters.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="pill-sm mt-3 cursor-pointer border border-slate-300 bg-white font-bold text-slate-700 transition-colors hover:border-emerald-400 dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-200 dark:hover:border-emerald-500/40"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          {/* Grid is desktop-only; the server renders as if on a desktop, so
              below lg the list is rendered too and a phone never flashes the grid. */}
          {viewMode === "grid" && (
            <>
              <div className="mt-6 space-y-4 lg:hidden">
                {shown.map((p) => (
                  <PropertyListCard key={p.id} property={p} />
                ))}
              </div>
              <div className="mt-6 hidden gap-6 lg:grid lg:grid-cols-3">
                {shown.map((p, i) => (
                  <PropertyGridCard key={p.id} property={p} headingLevel={headingLevel} priority={i < 3} />
                ))}
              </div>
            </>
          )}
          {viewMode === "list" && (
            <div className="mt-6 space-y-4">
              {shown.map((p, i) => (
                <PropertyListCard key={p.id} property={p} preloadPhoto={i === 0} />
              ))}
            </div>
          )}
          {viewMode === "map" && (
            <div className="mt-6">
              {/* Keyed on the filters so the selected pin resets to a home still shown. */}
              <PropertySplitMapView key={`${activeType}|${activeBeds}|${sortBy}`} properties={shown} />
            </div>
          )}
          {viewMode === "compact" && (
            <div className="mt-6">
              <PropertyCompactTable properties={shown} />
            </div>
          )}
        </>
      )}

      {hasFilters && shown.length > 0 && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-medium text-slate-600 underline cursor-pointer hover:text-emerald-800 dark:text-slate-400 dark:hover:text-emerald-300"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
