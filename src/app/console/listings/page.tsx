"use client";

import { useMemo, useState } from "react";

import { dateTime, timeAgo, useConsoleData } from "../_lib/console-client";
import type { ListingsData } from "../_lib/types";
import { HouseIcon } from "../_components/console-icons";
import { Empty, ErrorNotice, PageHeader, Pill, RefreshButton, Segmented, Skeleton, SkeletonRows, StatTile } from "../_components/ui";
import { ListingDrawer, statusTone } from "./listing-drawer";

/*
  Listings (console part 4c): every listing on the platform, with the controls
  to review, pause, archive, restore, mark as an example or delete it.
*/

type Show = "all" | "waiting" | "live" | "paused" | "archived" | "examples";
const LIVE = ["Published", "Under offer"];
const PAUSED = ["Paused", "Needs changes", "Draft"];

export default function ListingsPage() {
  const { data, error, loading, refresh, loadedAt } = useConsoleData<ListingsData>("/api/console/listings");
  const [show, setShow] = useState<Show>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const count = (fn: (s: string, ex: boolean) => boolean) => rows.filter((r) => fn(r.status, r.example)).length;
  const list = rows
    .filter((r) => {
      if (show === "waiting") return r.status === "Submitted";
      if (show === "live") return LIVE.includes(r.status);
      if (show === "paused") return PAUSED.includes(r.status);
      if (show === "archived") return r.status === "Archived";
      if (show === "examples") return r.example;
      return true;
    })
    .filter((r) => !query.trim() || `${r.title} ${r.place ?? ""} ${r.ownerEmail ?? ""} ${r.status}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <PageHeader
        title="Listings"
        description="Every listing on the platform. Open one to review it, take it out of search, archive or restore it, mark it as an example home, or delete it. Review decisions check the owner's plan, the same as /admin/moderation. Every change is recorded."
        actions={<RefreshButton onClick={refresh} loading={loading} loadedAt={loadedAt} />}
      />

      {error && !data ? <ErrorNotice error={error} onRetry={refresh} /> : null}
      {message ? <p role="status" className="mb-4 rounded-lg border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-3 py-2 text-xs text-[var(--aurora-good)]">{message}</p> : null}

      {!data ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile
            label="Waiting for review"
            icon={<HouseIcon className="h-4 w-4" />}
            value={count((s) => s === "Submitted")}
            tone={count((s) => s === "Submitted") ? "warn" : "good"}
            sub={count((s) => s === "Submitted") ? "submitted by their owners" : "Nothing to review"}
          />
          <StatTile label="Live" value={count((s) => LIVE.includes(s))} sub={`${count((s, ex) => LIVE.includes(s) && ex)} of them examples`} />
          <StatTile label="Paused or drafts" value={count((s) => PAUSED.includes(s))} sub="out of search" />
          <StatTile label="All listings" value={data.total} sub={`${count((s) => s === "Archived")} archived · ${count((s) => s === "Sold" || s === "Rented")} sold or let`} />
        </div>
      )}

      <div className="mb-3 mt-7 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label="Show listings"
            value={show}
            onChange={setShow}
            options={[
              { value: "all", label: "All" },
              { value: "waiting", label: `Waiting (${count((s) => s === "Submitted")})` },
              { value: "live", label: "Live" },
              { value: "paused", label: "Paused" },
              { value: "archived", label: "Archived" },
              { value: "examples", label: "Examples" },
            ]}
          />
        </div>
        <label className="w-full xl:w-72">
          <span className="sr-only">Search listings</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, place or owner"
            className="min-h-9 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none"
          />
        </label>
      </div>

      {!data && loading ? (
        <SkeletonRows rows={6} />
      ) : list.length === 0 ? (
        <Empty title={show === "waiting" ? "Nothing is waiting for review" : "No listings here"} />
      ) : (
        <div className="glass glass-stroke overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[var(--ink-subtle)]">
                <th scope="col" className="px-4 py-3 font-medium">Listing</th>
                <th scope="col" className="px-3 py-3 font-medium">Status</th>
                <th scope="col" className="px-3 py-3 font-medium">Owner</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">Price</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Last changed</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} onClick={() => setOpen(r.id)} className="cursor-pointer border-b border-white/[0.04] last:border-0 hover:bg-white/[0.03]">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(r.id);
                      }}
                      className="cursor-pointer text-left font-semibold text-[var(--ink)] hover:text-[var(--brand)] focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
                    >
                      {r.title}
                    </button>
                    <p className="mt-0.5 text-[var(--ink-subtle)]">
                      {r.listingType === "rent" ? "To rent" : "For sale"}
                      {r.place ? ` · ${r.place}` : ""}
                      {r.example ? " · example" : ""}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <Pill tone={statusTone(r.status)}>{r.status}</Pill>
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-3 text-[var(--ink-muted)]">{r.ownerEmail ?? "—"}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-[var(--ink-muted)]">{r.price ?? "—"}</td>
                  <td className="px-4 py-3 text-right text-[var(--ink-muted)]" title={dateTime(r.updatedAt ?? r.createdAt)}>
                    {timeAgo(r.updatedAt ?? r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data?.capped ? <p className="mt-3 text-xs text-[var(--aurora-warn)]">Showing the first 5,000 listings.</p> : null}

      {open ? (
        <ListingDrawer
          id={open}
          onClose={() => setOpen(null)}
          onChanged={() => void refresh()}
          onDeleted={(note) => {
            setMessage(note);
            void refresh();
          }}
        />
      ) : null}
    </>
  );
}
