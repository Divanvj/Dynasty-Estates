"use client";

import { useEffect, useId, useState } from "react";

import { formatDate, formatZAR } from "@/lib/formatters";
import { addWorkingDays, CLEARING_WORKING_DAYS, GRACE_DAYS, PLAN_MONTHS, proofFileName } from "@/lib/payments";
import { agentPlans, listingPackages } from "@/lib/pricing";

import { ConsoleRequestError, consoleFetch, consoleJson, dateTime, useConsole } from "../_lib/console-client";
import { CloseIcon } from "../_components/console-icons";
import { Button, ErrorNotice, Facts, Pill, cx } from "../_components/ui";
import { phaseTone, type PaymentRow } from "./payments-panel";

/*
  One package or plan, with the admin's payment controls (lister console A3,
  design section 6.10). Every change needs a note: it stays in the record's
  history, and the lister is e-mailed what changed (not the note).
*/

const field =
  "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none";
const small = "min-h-9 rounded-lg border border-white/10 bg-black/30 px-2.5 text-xs text-[var(--ink)] focus:border-[var(--brand)]/60 focus:outline-none";

const STATUS_WORD: Record<string, string> = {
  not_paid: "Not paid",
  invoice_sent: "Invoice sent",
  proof_uploaded: "Proof of payment",
  paid: "Paid",
  free: "Free",
};

const SAST = 2 * 3_600_000;
/** An ISO time as the South African calendar day, for a date input. */
const dayOf = (iso: string | null) => (iso ? new Date(Date.parse(iso) + SAST).toISOString().slice(0, 10) : "");
/** The end of a South African calendar day. */
const endOfDay = (day: string) => (day ? new Date(`${day}T23:59:00+02:00`).toISOString() : null);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-white/[0.06] px-5 py-4">
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-subtle)]">{title}</h3>
      {children}
    </section>
  );
}

export function PaymentDrawer({ row, onClose, onChanged }: { row: PaymentRow; onClose: () => void; onChanged: () => void }) {
  const { user } = useConsole();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [months, setMonths] = useState<number>(row.item?.kind === "plan" ? row.item.months : 1);
  const [clearingDay, setClearingDay] = useState(() => dayOf(addWorkingDays(new Date().toISOString(), CLEARING_WORKING_DAYS)));
  const [freeUntil, setFreeUntil] = useState("");
  const [endDay, setEndDay] = useState(dayOf(row.endsAt));
  const [grace, setGrace] = useState(String(row.graceDays ?? GRACE_DAYS));
  const audience = row.item?.kind === "package" ? listingPackages.find((p) => p.id === (row.item as { packageId: string }).packageId)?.audience ?? "sale" : "sale";
  const [itemId, setItemId] = useState(row.kind === "plan" ? (row.item?.kind === "plan" ? row.item.planId : "solo") : row.item?.kind === "package" ? row.item.packageId : "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function act(label: string, action: Record<string, unknown>) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const body = await consoleJson<{ note: string }>(user, "/api/console/payments", {
        method: "POST",
        body: JSON.stringify({ kind: row.kind, id: row.id, action: { ...action, note } }),
      });
      setNotice(body.note);
      setNote("");
      onChanged();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(null);
    }
  }

  /** Downloads a proof of payment through the console (each opening is recorded). */
  async function download(path: string, name: string) {
    setBusy(path);
    setError(null);
    try {
      const response = await consoleFetch(user, `/api/console/payments/proof?path=${encodeURIComponent(path)}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      // Saved under the lister's name, cleaned, with the extension of what the file really is.
      a.download = proofFileName(name, blob.type);
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(null);
    }
  }

  const noNote = !note.trim();
  const plan = row.kind === "plan";
  const offered = plan ? agentPlans.filter((p) => p.id !== "discovery") : listingPackages.filter((p) => p.audience === audience);

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Payment for ${row.ownerName}`}>
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/55" onClick={onClose} />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col border-l border-white/[0.08] bg-[rgba(9,12,26,0.97)] shadow-2xl backdrop-blur-xl">
        <header className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand)]">{plan ? "Agent plan" : "Listing package"}</p>
            <h2 className="font-display mt-1 break-words text-lg text-[var(--ink)]">{plan ? row.ownerName : row.listingTitle || "A listing"}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-subtle)]">
              <Pill tone={phaseTone(row.phase)}>{row.label}</Pill>
              {row.next ? <span>{row.next}</span> : null}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-xl text-[var(--ink-subtle)] hover:bg-white/[0.06]">
            <CloseIcon className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto pb-6">
          {error ? (
            <div className="px-5 pb-3">
              <ErrorNotice error={error} />
            </div>
          ) : null}
          {notice ? (
            <p role="status" className="mx-5 mb-3 rounded-lg border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-3 py-2 text-xs text-[var(--aurora-good)]">
              {notice}
            </p>
          ) : null}

          <Section title="Details">
            <Facts
              rows={[
                ...(plan ? [] : ([["Lister", row.ownerName]] as Array<[string, React.ReactNode]>)),
                ["Billing", row.item ? `${row.itemName}${row.item.amountZAR !== null ? ` · ${formatZAR(row.item.amountZAR)}` : ""}` : row.itemName],
                ...(plan && row.planId ? ([["Plan in force", agentPlans.find((p) => p.id === row.planId)?.name ?? row.planId]] as Array<[string, React.ReactNode]>) : []),
                ["Status", STATUS_WORD[row.status] ?? row.status],
                ["Started", row.startsAt ? formatDate(row.startsAt) : plan ? "Not yet" : "On its first day live"],
                ["Ends", row.endsAt ? formatDate(row.endsAt) : "No end set"],
                ["Grace after the end", `${row.graceDays} days`],
                ...(row.clearingUntil ? ([["Live while clearing until", formatDate(row.clearingUntil)]] as Array<[string, React.ReactNode]>) : []),
                ...(row.pauseAt && row.phase === "overdue" ? ([["Listings pause on", formatDate(row.pauseAt)]] as Array<[string, React.ReactNode]>) : []),
                [plan ? "Listings live · waiting" : "Listing", plan ? `${row.live} · ${row.waiting}` : row.live ? "Live" : row.waiting ? "Waiting to go live" : "Not live"],
              ]}
            />
          </Section>

          {row.proofs.length ? (
            <Section title="Proof of payment">
              <ul className="space-y-1.5 text-xs">
                {row.proofs.map((p) => (
                  <li key={p.path} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-3 py-2">
                    <span className="min-w-0 flex-1 break-words text-[var(--ink)]">
                      {p.name}
                      <span className="block text-[11px] text-[var(--ink-subtle)]">{dateTime(p.at)}</span>
                    </span>
                    <Button variant="ghost" loading={busy === p.path} onClick={() => void download(p.path, p.name)} aria-label={`Download ${p.name}`}>
                      Download
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="Change it">
            <label htmlFor={noteId} className="mb-1.5 block text-xs text-[var(--ink-muted)]">
              Note for the history (required). The lister is e-mailed what changed, not this note.
            </label>
            <textarea id={noteId} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className={field} placeholder="For example: EFT seen on the statement, reference INV-0012" />

            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button disabled={noNote} loading={busy === "invoice"} onClick={() => void act("invoice", { do: "status", to: "invoice_sent" })}>
                  Mark invoice sent
                </Button>
                <Button variant="ghost" disabled={noNote} loading={busy === "unpaid"} onClick={() => void act("unpaid", { do: "status", to: "not_paid" })}>
                  Back to not paid
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {plan ? (
                  <>
                    <label className="sr-only" htmlFor={`${noteId}-months`}>Months paid for</label>
                    <select id={`${noteId}-months`} value={months} onChange={(e) => setMonths(Number(e.target.value))} className={small}>
                      {PLAN_MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {m} {m === 1 ? "month" : "months"}
                        </option>
                      ))}
                    </select>
                  </>
                ) : null}
                <Button variant="primary" disabled={noNote || !row.item} loading={busy === "paid"} onClick={() => void act("paid", { do: "status", to: "paid", ...(plan ? { months } : {}) })}>
                  Mark paid
                </Button>
                {!row.item ? <span className="text-[11px] text-[var(--ink-subtle)]">Choose what it&apos;s for first, below.</span> : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`${noteId}-clearing`}>Live while clearing until</label>
                <input id={`${noteId}-clearing`} type="date" value={clearingDay} onChange={(e) => setClearingDay(e.target.value)} className={small} />
                <Button disabled={noNote || !clearingDay} loading={busy === "clearing"} onClick={() => void act("clearing", { do: "status", to: "proof_uploaded", clearingUntil: endOfDay(clearingDay) })}>
                  Allow while clearing
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`${noteId}-free`}>Free until (optional)</label>
                <input id={`${noteId}-free`} type="date" value={freeUntil} onChange={(e) => setFreeUntil(e.target.value)} className={small} />
                <Button disabled={noNote} loading={busy === "free"} onClick={() => void act("free", { do: "status", to: "free", endsAt: endOfDay(freeUntil) })}>
                  Free or trial
                </Button>
                <span className="text-[11px] text-[var(--ink-subtle)]">Leave the date empty for no end.</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`${noteId}-end`}>End date</label>
                <input id={`${noteId}-end`} type="date" value={endDay} onChange={(e) => setEndDay(e.target.value)} className={small} />
                <label className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                  Grace
                  <input type="number" min={0} max={60} value={grace} onChange={(e) => setGrace(e.target.value)} className={cx(small, "w-16")} />
                  days
                </label>
                <Button disabled={noNote || grace === ""} loading={busy === "dates"} onClick={() => void act("dates", { do: "dates", endsAt: endOfDay(endDay), graceDays: Number(grace) })}>
                  Set end date and grace
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
                <label className="sr-only" htmlFor={`${noteId}-item`}>{plan ? "Plan to bill" : "Package to bill"}</label>
                <select id={`${noteId}-item`} value={itemId} onChange={(e) => setItemId(e.target.value)} className={small}>
                  {!plan && !itemId ? <option value="">Choose a package</option> : null}
                  {offered.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <Button
                  disabled={noNote || !itemId || row.status === "proof_uploaded"}
                  loading={busy === "item"}
                  onClick={() => void act("item", plan ? { do: "item", planId: itemId, months } : { do: "item", packageId: itemId })}
                >
                  {plan ? "Bill this plan" : "Bill this package"}
                </Button>
              </div>
              <p className="text-[11px] text-[var(--ink-subtle)]">
                {row.status === "proof_uploaded"
                  ? "Proof of payment is being checked: mark it paid, or back to not paid, before billing something else."
                  : "Billing something else starts a new bill; what is in force now stays until it is paid."}
              </p>
            </div>
          </Section>

          <Section title="History">
            {row.history.length ? (
              <ol className="space-y-2">
                {[...row.history].reverse().map((h, i) => (
                  <li key={`${h.at}-${i}`} className="rounded-lg bg-white/[0.04] p-3 text-xs">
                    <p className="text-[var(--ink)]">
                      {STATUS_WORD[h.from] ?? h.from} → {STATUS_WORD[h.to] ?? h.to}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[var(--ink-muted)]">{h.note}</p>
                    <p className="mt-1 text-[11px] text-[var(--ink-subtle)]">
                      {h.by} · {dateTime(h.at)}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-[var(--ink-subtle)]">No changes yet.</p>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
