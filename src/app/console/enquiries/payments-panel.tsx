"use client";

import { formatDate } from "@/lib/formatters";
import type { BillItem, BillStatus, CoverChange, CoverPhase } from "@/lib/payments";

import { Empty, Pill, cx } from "../_components/ui";

/*
  Payments (lister console A3): every private listing's package and every
  billed agent plan, open bills and clearing first, then ending soonest. A row
  opens the payment drawer with the admin's controls.
*/

export type PaymentProof = { path: string; name: string; contentType: string; size: number; at: string; by: string };

export type PaymentRow = {
  kind: "package" | "plan";
  id: string;
  ownerId: string;
  ownerName: string;
  listingTitle: string | null;
  item: BillItem | null;
  itemName: string;
  status: BillStatus;
  phase: CoverPhase;
  label: string;
  next: string;
  planId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  graceDays: number;
  clearingUntil: string | null;
  pauseAt: string | null;
  proofs: PaymentProof[];
  history: CoverChange[];
  live: number;
  waiting: number;
  open: boolean;
};

export type PaymentsData = { rows: PaymentRow[]; openCount: number };

export function phaseTone(phase: CoverPhase): "neutral" | "brand" | "warn" | "bad" | "good" {
  if (phase === "proof_uploaded" || phase === "clearing") return "brand";
  if (phase === "overdue" || phase === "ended") return "bad";
  if (phase === "not_paid" || phase === "invoice_sent" || phase === "ending_soon") return "warn";
  return "good";
}

export function PaymentsPanel({ data, onOpen }: { data: PaymentsData; onOpen: (row: PaymentRow) => void }) {
  if (data.rows.length === 0) {
    return (
      <Empty title="No packages or plans billed yet">
        A private listing&apos;s package appears here once its lister chooses one; an agent&apos;s plan once it is billed from a plan request or set in Agents.
      </Empty>
    );
  }
  return (
    <>
      <div className="glass glass-stroke overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.06] text-[var(--ink-subtle)]">
              <th scope="col" className="px-4 py-3 font-medium">Lister</th>
              <th scope="col" className="px-3 py-3 font-medium">Status</th>
              <th scope="col" className="px-3 py-3 font-medium">For</th>
              <th scope="col" className="px-3 py-3 font-medium">Ends</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Live · waiting</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={`${r.kind}-${r.id}`} onClick={() => onOpen(r)} className="cursor-pointer border-b border-white/[0.04] last:border-0 hover:bg-white/[0.03]">
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(r);
                    }}
                    className="cursor-pointer text-left text-[var(--ink)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
                    aria-label={`Open the ${r.kind === "package" ? "package" : "plan"} of ${r.ownerName}`}
                  >
                    {r.ownerName}
                  </button>
                  <p className="mt-0.5 text-[11px] text-[var(--ink-subtle)]">{r.kind === "package" ? r.listingTitle || "A listing" : "Agent plan"}</p>
                </td>
                <td className="px-3 py-3">
                  <Pill tone={phaseTone(r.phase)}>{r.label}</Pill>
                  {r.proofs.length ? <span className="ml-1.5 text-[11px] text-[var(--ink-subtle)]">{r.proofs.length} proof{r.proofs.length === 1 ? "" : "s"}</span> : null}
                </td>
                <td className="px-3 py-3 text-[var(--ink-muted)]">{r.itemName}</td>
                <td className={cx("px-3 py-3 tabular-nums", r.phase === "overdue" || r.phase === "ended" ? "text-[var(--aurora-bad)]" : "text-[var(--ink-muted)]")}>
                  {r.phase === "clearing" ? `Clears by ${formatDate(r.clearingUntil)}` : r.endsAt ? formatDate(r.endsAt) : "—"}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-muted)]">
                  {r.live} · {r.waiting}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-[var(--ink-subtle)]">Open bills, proof to check and clearing come first, then what ends soonest. Click a row to change it.</p>
    </>
  );
}
