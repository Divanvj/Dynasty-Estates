"use client";

import Link from "next/link";

import { AgencyMembership } from "@/components/agency-membership";
import { AgentPhoneSettings } from "@/components/agent-phone-settings";
import { errorBoxClass, linkClass, PageHeading, panelClass } from "@/components/dashboard-ui";
import { PaymentPanel, useAccountPayments } from "@/components/payment-panel";
import { PractitionerProfile } from "@/components/practitioner-profile";
import { useAccountUid } from "@/lib/use-owner-listings";

// Pattern 5 — Settings (docs/dashboards/PLAN.md, Phase F). The agent's
// compliance record: FFC number and expiry, checked by an admin against the
// PPRA register. A warning shows here and on the dashboard 60 days before expiry.
// Lister console A3 adds the plan and its payment; tracker 2.2 the phone buyers
// may call or WhatsApp, shown only when the agent turns it on.

export default function AgentProfilePage() {
  const uid = useAccountUid();
  return (
    <>
      <PageHeading
        title="Profile"
        description="Your practitioner details, the phone buyers can reach you on, your plan and your agency. Dynasty checks your Fidelity Fund Certificate against the PPRA register and reminds you before it expires."
      />
      <PractitionerProfile uid={uid} />
      <AgentPhoneSettings uid={uid} />
      <PlanAndPayments uid={uid} />
      <AgencyMembership uid={uid} />
    </>
  );
}

/** The plan in force, how much of it is used, and its bill (lister console A3). */
function PlanAndPayments({ uid }: { uid: string | null | undefined }) {
  const payments = useAccountPayments(uid);
  const plan = payments.data?.plan ?? null;
  if (payments.state === "ready" && !plan && !payments.data?.packages.length) return null;
  return (
    <section id="plan" aria-labelledby="plan-heading" className={`mt-6 scroll-mt-24 ${panelClass}`}>
      <h2 id="plan-heading" className="text-lg font-semibold text-slate-900 dark:text-white">Plan and payments</h2>
      {payments.state === "loading" ? (
        <p role="status" className="mt-3 text-sm text-slate-600 dark:text-slate-300">Loading your plan…</p>
      ) : payments.state === "error" ? (
        <p role="alert" className={`mt-3 ${errorBoxClass}`}>Your plan couldn&rsquo;t be loaded. Check your connection and refresh the page.</p>
      ) : (
        <>
          {plan ? (
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-white">{plan.planName}</strong>
              {plan.agency ? " (your agency's plan)" : ""} · Live listings: {plan.live}
              {plan.limit !== null ? ` of ${plan.limit}` : ""}.{" "}
              <Link href="/pricing?for=agents" className={linkClass}>See plans</Link>
            </p>
          ) : null}
          {plan?.bill && uid ? (
            <div className="mt-4">
              <PaymentPanel data={plan.bill} uid={uid} onChanged={payments.reload} />
            </div>
          ) : plan && !plan.agency ? (
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              To move to a bigger plan, request it on the plans page; we e-mail you an invoice.
            </p>
          ) : null}
          {payments.data?.packages.length ? (
            <p className="mt-4 text-sm text-slate-700 dark:text-slate-300">
              You also have listings with their own package.{" "}
              <Link href="/seller/account" className={linkClass}>See their payments</Link>
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
