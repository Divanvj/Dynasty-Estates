"use client";

import Link from "next/link";

import { AgeChip, emptyBoxClass, errorBoxClass, linkClass, PageHeading, panelClass, primaryButtonClass } from "@/components/dashboard-ui";
import { ArrowLeftIcon } from "@/components/icons";
import { PaymentPanel, useAccountPayments } from "@/components/payment-panel";
import RoleGuard from "@/components/role-guard";
import { statusView } from "@/lib/listing-labels";
import { useAccountUid } from "@/lib/use-owner-listings";

// Account (lister console A3, design section 6.10): each private listing's
// package and where its payment stands, with "Upload proof of payment" while a
// bill is open. Sold, let and withdrawn listings come last.
export default function SellerAccountPage() {
  const uid = useAccountUid();
  const payments = useAccountPayments(uid);
  const packages = payments.data?.packages ?? [];
  return (
    <RoleGuard allowedRoles={["Seller", "Agent", "Admin"]} allowAnySignedIn featureName="Seller Portal">
      <main data-console className="min-h-screen bg-[var(--background)] px-4 py-5 text-slate-900 md:px-6 lg:px-8 dark:text-white">
        <div className="mx-auto max-w-[960px]">
          <Link href="/seller/portal" className={`mb-4 inline-flex items-center gap-1.5 text-sm ${linkClass}`}>
            <ArrowLeftIcon className="h-4 w-4" /> Seller portal
          </Link>
          <PageHeading
            title="Account"
            description="Each listing's package and its payment. We e-mail you an invoice; once it's paid, upload proof of payment here, or wait for us to confirm the payment."
          />

          {payments.data?.plan ? (
            <p className={`mb-5 ${panelClass} text-sm`}>
              Your agent plan is on your profile.{" "}
              <Link href="/agent/profile#plan" className={linkClass}>
                See your plan and payments
              </Link>
            </p>
          ) : null}

          {payments.state === "loading" ? (
            <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Loading your packages…</p>
          ) : payments.state === "error" ? (
            <p role="alert" className={errorBoxClass}>Your packages couldn&rsquo;t be loaded. Check your connection and refresh the page.</p>
          ) : packages.length === 0 ? (
            <div className={emptyBoxClass}>
              <p className="font-semibold text-slate-900 dark:text-white">No packages yet.</p>
              <p className="mt-1">You choose a package when you send a listing for review.</p>
              <Link href="/seller/listings/new" className={`${primaryButtonClass} mt-4 inline-flex`}>
                List a home
              </Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {packages.map((p) => (
                <li key={p.listingId} className={panelClass}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <h2 className="min-w-0 break-words text-lg font-semibold text-slate-900 dark:text-white">
                      <Link href={`/seller/listings/${p.listingId}`} className="underline-offset-2 hover:underline">
                        {p.title}
                      </Link>
                    </h2>
                    {p.listingStatus ? <AgeChip {...statusView({ status: p.listingStatus, waitingFor: p.waitingFor, pausedBy: p.pausedBy, archivedReason: p.archivedReason })} /> : null}
                  </div>
                  {uid ? <PaymentPanel data={p} uid={uid} onChanged={payments.reload} /> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </RoleGuard>
  );
}
