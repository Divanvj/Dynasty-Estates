"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ACTION_LABEL, NOTE_REQUIRED, titleConfirmed, type ListingAction } from "@/lib/console-listings";

import { ConsoleRequestError, consoleJson, dateTime, timeAgo, useConsole } from "../_lib/console-client";
import type { ListingDetail } from "../_lib/types";
import { CloseIcon } from "../_components/console-icons";
import { Button, ErrorNotice, Facts, Pill, Skeleton, cx } from "../_components/ui";

/*
  Console part 4c: one listing with its stats and the controls that change it.
  Review decisions use the same function as /admin/moderation, plan check included.
*/

const field =
  "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-white/[0.06] px-5 py-4">
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-subtle)]">{title}</h3>
      {children}
    </section>
  );
}

export function statusTone(status: string): "brand" | "good" | "warn" | "bad" | "neutral" {
  if (status === "Submitted") return "brand";
  if (status === "Published" || status === "Under offer") return "good";
  if (status === "Needs changes" || status === "Paused") return "warn";
  if (status === "Archived") return "neutral";
  return "neutral";
}

export function ListingDrawer({ id, onClose, onChanged, onDeleted }: { id: string; onClose: () => void; onChanged: () => void; onDeleted: (note: string) => void }) {
  const { user } = useConsole();
  const [d, setD] = useState<ListingDetail | null>(null);
  const [loadError, setLoadError] = useState<ConsoleRequestError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirmTitle, setConfirmTitle] = useState("");

  const load = useCallback(async () => {
    try {
      setD(await consoleJson<ListingDetail>(user, `/api/console/listings?id=${encodeURIComponent(id)}`));
      setLoadError(null);
    } catch (err) {
      setLoadError(err as ConsoleRequestError);
    }
  }, [user, id]);

  useEffect(() => {
    // Loading when the drawer opens is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function post(label: string, payload: Record<string, unknown>) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const body = await consoleJson<{ note: string; detail?: ListingDetail; deleted?: boolean }>(user, "/api/console/listings", {
        method: "POST",
        body: JSON.stringify({ id, ...payload }),
      });
      if (body.deleted) {
        onDeleted(body.note);
        onClose();
        return;
      }
      if (body.detail) setD(body.detail);
      setNotice(body.note);
      setNote("");
      onChanged();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(null);
    }
  }

  const needsNote = (a: ListingAction) => NOTE_REQUIRED.has(a) && !note.trim();

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Listing details">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/55" onClick={onClose} />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col border-l border-white/[0.08] bg-[rgba(9,12,26,0.97)] shadow-2xl backdrop-blur-xl">
        <header className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand)]">Listing</p>
            <h2 className="font-display mt-1 break-words text-lg text-[var(--ink)]">
              {d ? d.slug ? <Link href={`/property/${d.slug}`} className="hover:underline">{d.title}</Link> : d.title : "Loading…"}
            </h2>
            {d ? (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-subtle)]">
                <Pill tone={statusTone(d.status)}>{d.status}</Pill>
                {d.example ? <Pill tone="warn">Example</Pill> : null}
                <span>{d.listingType === "rent" ? "To rent" : "For sale"}{d.place ? ` · ${d.place}` : ""}</span>
              </p>
            ) : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-xl text-[var(--ink-subtle)] hover:bg-white/[0.06]">
            <CloseIcon className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto pb-6">
          {loadError ? (
            <div className="px-5">
              <ErrorNotice error={loadError} />
            </div>
          ) : !d ? (
            <div className="space-y-3 px-5">
              <Skeleton className="h-24" />
              <Skeleton className="h-40" />
            </div>
          ) : (
            <>
              {error ? (
                <div className="px-5 pb-3">
                  <ErrorNotice error={error} />
                </div>
              ) : null}
              {notice ? <p role="status" className="mx-5 mb-3 rounded-lg border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-3 py-2 text-xs text-[var(--aurora-good)]">{notice}</p> : null}

              <Section title="Details">
                <Facts
                  rows={[
                    ["Price", d.price !== null ? `${d.price}${d.listingType === "rent" && !/month/i.test(d.price) ? " a month" : ""}` : "Not set"],
                    ["Owner", d.owner ? `${d.owner.email ?? d.owner.uid}${d.owner.role ? ` (${d.owner.role})` : ""}` : "None"],
                    ["Filed", d.createdAt ? `${dateTime(d.createdAt)} (${timeAgo(d.createdAt)})` : "—"],
                    ["Last changed", dateTime(d.updatedAt)],
                    ["First published", d.publishedAt ? dateTime(d.publishedAt) : "Not yet"],
                    ...(d.moderationFeedback ? ([["Note to the owner", d.moderationFeedback]] as Array<[string, string]>) : []),
                  ]}
                />
              </Section>

              <Section title="Last 30 days">
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ["Views", d.stats.last30.views],
                    ["Saves", d.stats.last30.saves],
                    ["Phone and WhatsApp taps", d.stats.last30.contactClicks],
                  ].map(([label, n]) => (
                    <div key={label as string} className="rounded-xl bg-white/[0.04] px-2 py-3">
                      <p className="font-display text-xl tabular-nums text-[var(--ink)]">{n as number}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-subtle)]">{label as string}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">
                  All time: {d.stats.allTime.views} views, {d.stats.allTime.saves} saves. {d.enquiries} enquir{d.enquiries === 1 ? "y" : "ies"} and {d.applications} application{d.applications === 1 ? "" : "s"} (open them in{" "}
                  <Link href="/console/enquiries" className="text-[var(--brand)] hover:underline">Enquiries</Link>).
                </p>
              </Section>

              {d.actions.length ? (
                <Section title={d.status === "Submitted" ? "Review" : "Manage"}>
                  <label htmlFor="listing-note" className="mb-1.5 block text-xs text-[var(--ink-subtle)]">
                    Note to the owner {d.actions.some((a) => NOTE_REQUIRED.has(a)) ? "(needed to send it back, reject or take it out of search; they see it)" : "(optional)"}
                  </label>
                  <textarea id="listing-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} className={field} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {d.actions.map((a) => (
                      <Button
                        key={a}
                        variant={a === "approve" ? "primary" : a === "reject" || a === "archive" ? "danger" : "secondary"}
                        disabled={needsNote(a)}
                        loading={busy === a}
                        onClick={() => void post(a, { action: a, note })}
                      >
                        {ACTION_LABEL[a]}
                      </Button>
                    ))}
                  </div>
                  {d.status === "Submitted" ? <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">Once approved, it goes live when it is paid for and the owner&apos;s plan has room. Until then it waits as approved.</p> : null}
                </Section>
              ) : null}

              <Section title="Example home">
                <p className="mb-2 text-xs text-[var(--ink-subtle)]">
                  An example home is labelled as one and takes no enquiries. Examples come off before the launch gate.
                </p>
                <Button loading={busy === "example"} onClick={() => void post("example", { example: !d.example })}>
                  {d.example ? "No longer an example" : "Mark as an example home"}
                </Button>
              </Section>

              <Section title="Delete listing">
                <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                  Deletes the listing, its photo checks and its statistics. Enquiries and applications about it are kept (they are the buyers&apos;
                  records). Its photos are removed by the nightly clean-up. This can&apos;t be undone; archiving hides it instead.
                </p>
                <label htmlFor="listing-delete" className="mt-3 block text-xs text-[var(--ink-subtle)]">
                  Type <span className="text-[var(--ink)]">{d.title}</span> to confirm
                </label>
                <input id="listing-delete" value={confirmTitle} onChange={(e) => setConfirmTitle(e.target.value)} autoComplete="off" className={cx(field, "mt-1.5")} />
                <Button variant="danger" className="mt-2" disabled={!titleConfirmed(confirmTitle, d.title)} loading={busy === "delete"} onClick={() => void post("delete", { delete: true, confirm: confirmTitle })}>
                  Delete this listing
                </Button>
              </Section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
