"use client";

import { useEffect, useId, useState } from "react";

import { AgeChip, errorBoxClass, primaryButtonClass, rowClass, secondaryButtonClass } from "@/components/dashboard-ui";
import { accountApi } from "@/lib/account-api";
import { formatDate, formatZAR } from "@/lib/formatters";
import { uploadPaymentProof } from "@/lib/payment-proof";
import { packagesFor } from "@/lib/pricing";
import type { AccountPayments, PaymentPanelData } from "@/lib/server/payments";

/*
  A plan's or a package's payment, as its lister sees it (lister console A3,
  design section 6.10): where it stands and what happens next, what it is for,
  when it ends, the proof sent, and "Upload proof of payment" while the bill
  is open. Used on /seller/account, a listing's page and the agent's profile.
*/

export type { AccountPayments, PaymentPanelData };

/** The signed-in account's plan and packages (GET /api/account/payments). */
export function useAccountPayments(uid: string | null | undefined) {
  const [loaded, setLoaded] = useState<{ uid: string; data: AccountPayments | null; failed: boolean } | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    accountApi<AccountPayments>("/api/account/payments")
      .then((data) => {
        if (!cancelled) setLoaded({ uid, data, failed: false });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Could not load this account's payments:", error);
        setLoaded({ uid, data: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [uid, version]);
  const current = uid && loaded?.uid === uid ? loaded : null;
  return {
    data: current?.data ?? null,
    state: (uid === null ? "ready" : !current ? "loading" : current.failed ? "error" : "ready") as "loading" | "ready" | "error",
    reload: () => setVersion((v) => v + 1),
  };
}

function tone(phase: string): "late" | "soon" | "neutral" | "good" {
  if (phase === "paid" || phase === "free") return "good";
  if (phase === "overdue" || phase === "ended") return "late";
  if (phase === "not_paid" || phase === "invoice_sent" || phase === "ending_soon") return "soon";
  return "neutral";
}

export function PaymentPanel({
  data,
  uid,
  onChanged,
  title,
  primary = false,
}: {
  data: PaymentPanelData;
  uid: string;
  onChanged: () => void;
  /** A heading above the panel, e.g. the listing's title on the account page. */
  title?: string;
  /** Upload proof of payment is the page's main action (a listing waiting for payment). */
  primary?: boolean;
}) {
  const inputId = useId();
  const helpId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function send(file: File) {
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const { path, name } = await uploadPaymentProof(file, uid);
      const result = await accountApi<{ label: string; next: string }>("/api/account/payments/proof", {
        method: "POST",
        body: { kind: data.kind, id: data.id, path, name },
      });
      setSent(`${name} was sent. ${result.next}`);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The file couldn't be sent. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const item = data.item ? `${data.itemName}${data.amountZAR !== null ? ` · ${formatZAR(data.amountZAR)}` : ""}` : data.itemName;

  return (
    <div className={rowClass}>
      {title ? <h3 className="mb-2 font-semibold text-slate-900 dark:text-white">{title}</h3> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <AgeChip label={data.label} tone={tone(data.phase)} />
        <span className="text-sm font-semibold text-slate-900 dark:text-white">{item}</span>
      </div>
      {data.next ? <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{data.next}</p> : null}
      {data.endsAt && data.phase !== "clearing" ? (
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {data.phase === "overdue" || data.phase === "ended" ? "Ended" : "Ends"} {formatDate(data.endsAt)}
        </p>
      ) : null}

      {data.proofs.length ? (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Proof of payment sent</p>
          <ul className="mt-1 space-y-0.5 text-sm text-slate-700 dark:text-slate-300">
            {data.proofs.map((p, i) => (
              <li key={`${p.name}-${i}`} className="break-words">
                {p.name}
                {p.at ? <span className="text-slate-500 dark:text-slate-400"> · {formatDate(p.at)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {data.canUpload ? (
        <div className="mt-4">
          <label
            htmlFor={inputId}
            aria-disabled={busy || undefined}
            className={`${primary ? primaryButtonClass : secondaryButtonClass} inline-flex cursor-pointer items-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-emerald-600 ${busy ? "pointer-events-none opacity-60" : ""}`}
          >
            {busy ? "Sending…" : data.proofs.length ? "Upload another file" : "Upload proof of payment"}
            <input
              id={inputId}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-describedby={helpId}
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void send(file);
              }}
            />
          </label>
          <p id={helpId} className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
            A PDF, or a photo of the deposit slip, smaller than 10 MB. Only you and Dynasty&rsquo;s team can see it.
          </p>
        </div>
      ) : null}
      {sent ? (
        <p role="status" className="mt-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {sent}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={`mt-3 ${errorBoxClass}`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Choosing a package for an approved listing that has none (one in review
 * before payments began, or put back for review after a long pause). The
 * bill then shows in the panel above, with "Upload proof of payment".
 */
export function PackageChooser({ listingId, listingType, onChosen }: { listingId: string; listingType: "sale" | "rent"; onChosen: () => void }) {
  const offered = packagesFor(listingType);
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasonId = useId();

  async function choose() {
    if (!choice) {
      setError("Choose a package first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await accountApi("/api/account/payments/package", { method: "POST", body: { listingId, packageId: choice } });
      onChosen();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The package couldn't be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={rowClass}>
      <fieldset>
        <legend className="font-semibold text-slate-900 dark:text-white">Choose a package</legend>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
          Your listing is approved. Choose how long it stays live and we e-mail you an invoice. It goes live once it&rsquo;s paid.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {offered.map((p) => (
            <label
              key={p.id}
              className={`flex cursor-pointer flex-col gap-1 rounded-2xl border p-4 text-sm transition-colors ${
                choice === p.id
                  ? "border-[var(--brand-teal-deep)] bg-emerald-50/80 dark:border-emerald-500/60 dark:bg-emerald-500/10"
                  : "border-slate-200 bg-white/70 hover:border-slate-300 dark:border-white/10 dark:bg-surface-ink/60 dark:hover:border-white/20"
              }`}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`package-${listingId}`}
                  value={p.id}
                  checked={choice === p.id}
                  onChange={() => {
                    setChoice(p.id);
                    setError(null);
                  }}
                  className="h-4 w-4 accent-[var(--brand-teal-deep)]"
                />
                <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
              </span>
              <span className="text-slate-700 dark:text-slate-300">
                {p.durationDays} days live · <span className="tabular-nums">{formatZAR(p.priceZAR)}</span>
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400">{p.note}</span>
            </label>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">Its days start when it goes live.</p>
      </fieldset>
      <button type="button" onClick={() => void choose()} disabled={busy} aria-describedby={error ? reasonId : undefined} className={`mt-4 ${primaryButtonClass}`}>
        {busy ? "Saving…" : "Choose this package"}
      </button>
      {error ? (
        <p id={reasonId} role="alert" className={`mt-3 ${errorBoxClass}`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
