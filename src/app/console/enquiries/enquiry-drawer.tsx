"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { APPLICATION_STATUSES, BILLING_STEPS, ENQUIRY_STAGES, SUPPORT_STATUSES, type EnquiryType } from "@/lib/console-enquiries";
import { PLAN_MONTHS } from "@/lib/payments";
import { agentPlans } from "@/lib/pricing";

import { ConsoleRequestError, consoleJson, dateTime, timeAgo, useConsole } from "../_lib/console-client";
import { CloseIcon, LockSmallIcon } from "../_components/console-icons";
import { Button, ErrorNotice, Facts, Pill, Segmented, Skeleton, cx } from "../_components/ui";

/*
  One enquiry, with the controls to act on it (console part 4a). Personal
  details stay hidden until "Show", which the server records in the event log
  (owner decision, 7 Dec 2026).
*/

type Entry = { at: number; by: string; text: string; delivered?: boolean };
export type EnquiryDetail = {
  type: EnquiryType;
  id: string;
  createdAt: string | null;
  stage: string;
  record: { notes: Entry[]; replies: Entry[]; billing: string | null; lastNudgedAt: number | null };
  about?: string | null;
  href?: string | null;
  kind?: string;
  firstRespondedAt?: string | null;
  updatedAt?: string | null;
  ownerKnown?: boolean;
  spam?: boolean;
  canNudge?: boolean;
  leaseTerm?: string | null;
  monthlyRentZAR?: number | null;
  occupationDate?: string | null;
  requestedPlanId?: string | null;
  currentPlan?: string | null;
  summary?: string | null;
  ffcExpiry?: string | null;
  decisionNote?: string | null;
};

const TYPE_LABEL: Record<EnquiryType, string> = {
  enquiry: "Listing enquiry",
  application: "Tenancy application",
  support: "Support request",
  package: "Package request",
  agent: "Agent application",
};
const KIND: Record<string, string> = { tour: "Virtual tour request", viewing: "Viewing request", message: "Message" };
const WORD: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  viewing: "Viewing",
  offer: "Offer",
  won: "Won",
  lost: "Lost",
  submitted: "New",
  vetting: "Checking",
  approved: "Approved",
  declined: "Declined",
  withdrawn: "Withdrawn",
  in_progress: "In progress",
  closed: "Closed",
  pending: "Waiting",
  verified: "Verified",
  rejected: "Turned down",
  requested: "Requested",
  invoiced: "Invoiced",
  paid: "Paid",
};
const word = (s: string) => WORD[s] ?? s.replace(/_/g, " ");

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

export function EnquiryDrawer({ type, id, onClose, onChanged }: { type: EnquiryType; id: string; onClose: () => void; onChanged: () => void }) {
  const { user } = useConsole();
  const [detail, setDetail] = useState<EnquiryDetail | null>(null);
  const [loadError, setLoadError] = useState<ConsoleRequestError | null>(null);
  const [revealed, setRevealed] = useState<{ fields: Array<[string, string]>; message: string | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [reply, setReply] = useState("");
  const [agentNote, setAgentNote] = useState("");
  const [planId, setPlanId] = useState<string>("");
  const [custom, setCustom] = useState("");
  const [months, setMonths] = useState<number>(1);

  useEffect(() => {
    let live = true;
    consoleJson<EnquiryDetail>(user, `/api/console/enquiries?type=${type}&id=${encodeURIComponent(id)}`)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        setPlanId(d.requestedPlanId ?? "discovery");
      })
      .catch((e: ConsoleRequestError) => live && setLoadError(e));
    return () => {
      live = false;
    };
  }, [user, type, id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function act(label: string, payload: Record<string, unknown>, after?: () => void) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const body = await consoleJson<{ note: string; detail: EnquiryDetail }>(user, "/api/console/enquiries", {
        method: "POST",
        body: JSON.stringify({ type, id, ...payload }),
      });
      setDetail(body.detail);
      setNotice(body.note);
      after?.();
      onChanged();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(null);
    }
  }

  async function reveal() {
    setBusy("reveal");
    setError(null);
    try {
      setRevealed(await consoleJson(user, "/api/console/enquiries", { method: "POST", body: JSON.stringify({ type, id, reveal: true }) }));
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(null);
    }
  }

  const d = detail;
  const chosenPlan = agentPlans.find((p) => p.id === planId);

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`${TYPE_LABEL[type]} details`}>
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/55" onClick={onClose} />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col border-l border-white/[0.08] bg-[rgba(9,12,26,0.97)] shadow-2xl backdrop-blur-xl">
        <header className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand)]">{TYPE_LABEL[type]}</p>
            <h2 className="font-display mt-1 break-words text-lg text-[var(--ink)]">
              {d?.about ? d.href ? <Link href={d.href} className="hover:underline">{d.about}</Link> : d.about : d?.summary ?? (d ? TYPE_LABEL[type] : "Loading…")}
            </h2>
            {d ? (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-subtle)]">
                <Pill tone={d.stage === "new" || d.stage === "submitted" || d.stage === "pending" ? "brand" : "neutral"}>{word(d.stage)}</Pill>
                {d.spam ? <Pill tone="bad">Spam</Pill> : null}
                <span title={dateTime(d.createdAt)}>Received {timeAgo(d.createdAt)}</span>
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
                    ["Received", dateTime(d.createdAt)],
                    ...(d.kind ? ([["Type", KIND[d.kind] ?? d.kind]] as Array<[string, string]>) : []),
                    ...(type === "enquiry" ? ([["First reply", d.firstRespondedAt ? dateTime(d.firstRespondedAt) : "Not yet"]] as Array<[string, string]>) : []),
                    ...(d.leaseTerm ? ([["Lease", d.leaseTerm]] as Array<[string, string]>) : []),
                    ...(d.monthlyRentZAR ? ([["Rent", `R ${d.monthlyRentZAR.toLocaleString("en-ZA")} a month`]] as Array<[string, string]>) : []),
                    ...(d.occupationDate ? ([["Moving in", d.occupationDate]] as Array<[string, string]>) : []),
                    ...(type === "package" ? ([["Billing", word(d.record.billing ?? "requested")], ["Current plan", d.currentPlan ?? "None"]] as Array<[string, string]>) : []),
                    ...(d.ffcExpiry ? ([["Certificate expires", d.ffcExpiry]] as Array<[string, string]>) : []),
                    ...(d.decisionNote ? ([["Decision note", d.decisionNote]] as Array<[string, string]>) : []),
                  ]}
                />
              </Section>

              <Section title="Personal details">
                {revealed ? (
                  <>
                    {revealed.fields.length ? <Facts rows={revealed.fields} /> : <p className="text-xs text-[var(--ink-subtle)]">No contact details were given.</p>}
                    {revealed.message ? <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-white/[0.04] p-3 text-xs leading-relaxed text-[var(--ink)]">{revealed.message}</p> : null}
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button onClick={() => void reveal()} loading={busy === "reveal"}>
                      <LockSmallIcon className="h-3.5 w-3.5" />
                      Show personal details
                    </Button>
                    <span className="text-[11px] text-[var(--ink-subtle)]">Names, contact details and the message. Each view is recorded in the event log.</span>
                  </div>
                )}
              </Section>

              {type === "enquiry" ? (
                <Section title="Manage">
                  <div className="max-w-full overflow-x-auto">
                    <Segmented label="Stage" value={d.stage as (typeof ENQUIRY_STAGES)[number]} onChange={(stage) => void act("stage", { action: "stage", stage })} options={ENQUIRY_STAGES.map((s) => ({ value: s, label: word(s) }))} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button onClick={() => void act("nudge", { action: "nudge" })} loading={busy === "nudge"} disabled={!d.canNudge} title={d.ownerKnown ? undefined : "No listing owner on this enquiry"}>
                      Remind the listing&apos;s owner
                    </Button>
                    {!d.spam ? (
                      <Button variant="danger" onClick={() => void act("spam", { action: "spam" })} loading={busy === "spam"}>
                        Mark as spam
                      </Button>
                    ) : null}
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">
                    {d.record.lastNudgedAt ? `Owner last reminded ${timeAgo(d.record.lastNudgedAt)}. ` : ""}A reminder e-mails the owner once a day at most.
                  </p>
                </Section>
              ) : null}

              {type === "application" ? (
                <Section title="Manage">
                  <label className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-subtle)]">
                    Status
                    <select value={d.stage} disabled={busy !== null} onChange={(e) => void act("status", { action: "applicationStatus", status: e.target.value })} className={cx(field, "w-auto cursor-pointer")}>
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {word(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">The listing&apos;s owner normally decides; change it here only to help or to correct a mistake.</p>
                </Section>
              ) : null}

              {type === "package" ? (
                <Section title="Billing and plan">
                  <Segmented label="Billing" value={(d.record.billing ?? "requested") as (typeof BILLING_STEPS)[number]} onChange={(step) => void act("billing", { action: "billing", step })} options={BILLING_STEPS.map((s) => ({ value: s, label: word(s) }))} />
                  {d.requestedPlanId ? (
                    <div className="mt-4 flex flex-wrap items-end gap-2">
                      <label className="text-xs text-[var(--ink-subtle)]">
                        Plan
                        <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={cx(field, "mt-1 w-auto cursor-pointer")}>
                          {agentPlans.filter((p) => p.id !== "discovery").map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.liveListings === null ? "agreed number" : `${p.liveListings} live`})
                            </option>
                          ))}
                        </select>
                      </label>
                      {chosenPlan?.liveListings === null ? (
                        <input type="number" min={1} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Listings agreed" aria-label="Live listings agreed" className={cx(field, "w-36")} />
                      ) : null}
                      <label className="text-xs text-[var(--ink-subtle)]">
                        Period
                        <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className={cx(field, "mt-1 w-auto cursor-pointer")}>
                          {PLAN_MONTHS.map((m) => (
                            <option key={m} value={m}>
                              {m} {m === 1 ? "month" : "months"}
                            </option>
                          ))}
                        </select>
                      </label>
                      <Button variant="primary" disabled={planId === "discovery"} loading={busy === "plan"} onClick={() => void act("plan", { action: "activatePlan", planId, months, liveListings: custom ? Number(custom) : null })}>
                        Bill this plan and close
                      </Button>
                      <p className="w-full text-[11px] text-[var(--ink-subtle)]">The plan goes on the agent&apos;s bill. Mark it paid under Payments once the invoice is paid; their plan in force stays until then.</p>
                    </div>
                  ) : (
                    <p className="mt-3 text-[11px] text-[var(--ink-subtle)]">A private listing package. The lister now chooses it when they send the listing for review; its bill is under Payments.</p>
                  )}
                </Section>
              ) : null}

              {type === "support" || type === "package" ? (
                <Section title="Reply by e-mail">
                  <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={4} maxLength={4000} className={field} placeholder="Your answer. It goes to the address on the request, from the site's address." />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button variant="primary" disabled={!reply.trim()} loading={busy === "reply"} onClick={() => void act("reply", { action: "reply", text: reply }, () => setReply(""))}>
                      Send reply
                    </Button>
                    <Segmented label="Status" value={d.stage as (typeof SUPPORT_STATUSES)[number]} onChange={(status) => void act("status", { action: "supportStatus", status })} options={SUPPORT_STATUSES.map((s) => ({ value: s, label: word(s) }))} />
                  </div>
                  {d.record.replies.length ? (
                    <ol className="mt-3 space-y-2">
                      {[...d.record.replies].reverse().map((r, i) => (
                        <li key={`${r.at}-${i}`} className="rounded-lg bg-white/[0.04] p-3 text-xs">
                          <p className="whitespace-pre-wrap break-words text-[var(--ink)]">{r.text}</p>
                          <p className="mt-1 text-[11px] text-[var(--ink-subtle)]">
                            {r.by} · {dateTime(r.at)} {r.delivered === false ? <span className="text-[var(--aurora-bad)]">· not delivered</span> : null}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </Section>
              ) : null}

              {type === "agent" && d.stage === "pending" ? (
                <Section title="Decide">
                  <p className="mb-2 text-xs text-[var(--ink-subtle)]">
                    Check the FFC number on the{" "}
                    <a href="https://theppra.org.za" target="_blank" rel="noreferrer" className="text-[var(--brand)] hover:underline">
                      PPRA register
                    </a>{" "}
                    first (Show personal details gives the number).
                  </p>
                  <textarea value={agentNote} onChange={(e) => setAgentNote(e.target.value)} rows={2} maxLength={500} className={field} placeholder="Why it's turned down (needed to turn down; the applicant sees it)" />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="primary" loading={busy === "verify"} onClick={() => void act("verify", { action: "decideAgent", decision: "verify" })}>
                      Verify and give agent access
                    </Button>
                    <Button variant="danger" disabled={!agentNote.trim()} loading={busy === "reject"} onClick={() => void act("reject", { action: "decideAgent", decision: "reject", note: agentNote })}>
                      Turn down
                    </Button>
                  </div>
                </Section>
              ) : null}

              <Section title="Team notes">
                {d.record.notes.length ? (
                  <ol className="mb-3 space-y-2">
                    {[...d.record.notes].reverse().map((n, i) => (
                      <li key={`${n.at}-${i}`} className="rounded-lg bg-white/[0.04] p-3 text-xs">
                        <p className="whitespace-pre-wrap break-words text-[var(--ink)]">{n.text}</p>
                        <p className="mt-1 text-[11px] text-[var(--ink-subtle)]">
                          {n.by} · {dateTime(n.at)}
                        </p>
                      </li>
                    ))}
                  </ol>
                ) : null}
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className={field} placeholder="Only the team sees notes. Don't copy personal details into them." />
                <Button className="mt-2" disabled={!note.trim()} loading={busy === "note"} onClick={() => void act("note", { action: "note", text: note }, () => setNote(""))}>
                  Add note
                </Button>
              </Section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
