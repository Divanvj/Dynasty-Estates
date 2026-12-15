"use client";

import Link from "next/link";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useEffect, useState } from "react";

import { EnquiryList, useOwnerInquiries } from "@/components/enquiry-inbox";
import { AgeChip, PageHeading, panelClass, primaryButtonClass, secondaryButtonClass, SummaryStrip } from "@/components/dashboard-ui";
import { useAccountPayments } from "@/components/payment-panel";
import RoleGuard from "@/components/role-guard";
import TenancyApplications from "@/components/tenancy-applications";
import { auth } from "@/lib/firebase";
import { countOf, formatNumber } from "@/lib/formatters";
import { ACTIVE_CATALOGUE_STATUSES, PUBLIC_LISTING_STATUSES } from "@/lib/types/domain";
import { ListingActionsMenu } from "@/components/listing-actions-menu";
import { statusView } from "@/lib/listing-labels";
import { CLOSED_LISTING_STATUSES, getSellerListings, type SellerListing } from "@/lib/seller-listings";
import { lastDays, sumStats } from "@/lib/listing-stats";
import { useOwnerStats, viewsByListing } from "@/lib/listing-stats-client";

// Three sample listings used to show here when nobody was signed in. Only the
// account's own stored listings are shown now.
//
// A four-step "Next steps" checklist (Upload media, Refine pricing, Set
// visibility, Review leads) also sat beside the list. Nothing in it was
// clickable or ever ticked off, so it was removed.

type LoadState = "loading" | "ready" | "error";

export default function SellerPortal() {
  // undefined until Firebase has said whether anyone is signed in.
  const [user, setUser] = useState<User | null | undefined>(auth ? undefined : null);
  const [listings, setListings] = useState<SellerListing[]>([]);
  // The counters used to read 0 while the query was still running, and a
  // failed query left them at 0 for good with nothing said.
  const [loadState, setLoadState] = useState<LoadState>(auth ? "loading" : "error");
  // Shared with the agent dashboard (components/enquiry-inbox.tsx).
  const inbox = useOwnerInquiries(user === undefined ? undefined : (user?.uid ?? null));
  const [since] = useState(() => lastDays(30)[0]);
  const stats = useOwnerStats(user === undefined ? undefined : (user?.uid ?? null), since);
  const views = stats.rows ? viewsByListing(stats.rows) : null;
  // Lister console A3: each listing's package, for the row of one waiting for payment.
  const payments = useAccountPayments(user === undefined ? undefined : (user?.uid ?? null));
  const packageOf = new Map((payments.data?.packages ?? []).map((p) => [p.listingId, p]));

  useEffect(() => {
    if (!auth) return;

    return onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setListings([]);
        setLoadState("ready");
        return;
      }
      setLoadState("loading");
      try {
        setListings(await getSellerListings(currentUser.uid));
        setLoadState("ready");
      } catch (error) {
        console.error("Could not load the seller's listings:", error);
        setLoadState("error");
      }
    });
  }, []);

  // After a move from a row's More menu. Keeps the rows on screen meanwhile.
  async function reloadListings() {
    if (!user) return;
    try {
      setListings(await getSellerListings(user.uid));
    } catch (error) {
      console.error("Could not reload the seller's listings:", error);
    }
  }

  /**
   * Derived from the seller's own listings, the way the agent dashboard does
   * it.
   *
   * These four cards used to be the constants `12`, `48`, `26%` and `8.4k`,
   * rendered above the seller's real listings. Someone with two homes on the
   * platform was told they had twelve, and the number never moved when they
   * published a third. "Leads this week" and "Avg. enquiry rate" had no source
   * at all — there is no per-seller enquiry query in this app — so rather than
   * keep inventing them they are gone, and the two facts the listings really
   * do carry take their place.
   */
  const activeListings = listings.filter((listing) =>
    (ACTIVE_CATALOGUE_STATUSES as readonly string[]).includes(listing.status),
  ).length;
  const draftListings = listings.filter((listing) => listing.status === "Draft").length;
  const inquiries = inbox.items;
  const newInquiries = inquiries.filter((item) => item.status === "new").length;

  // "Property views" used to sum a `views` field nothing wrote (always 0).
  // Views now come from listing_stats, counted by /api/track (Phase B).
  const cards = [
    { label: "Active listings", value: `${activeListings}`, ready: loadState === "ready" },
    { label: "Drafts", value: formatNumber(draftListings), ready: loadState === "ready" },
    { label: "New enquiries", value: formatNumber(newInquiries), ready: inbox.state === "ready" },
    { label: "Views, 30 days", value: stats.rows ? formatNumber(sumStats(stats.rows).views) : "Error", ready: Boolean(stats.rows) || stats.failed },
  ];

  return (
    <RoleGuard
      allowedRoles={["Seller", "Agent", "Admin"]}
      allowAnySignedIn
      featureName="Seller Portal"
    >
      <main data-console className="min-h-screen bg-[var(--background)] px-4 py-8 text-slate-900 md:px-8 dark:text-white">
      <div className="mx-auto max-w-[1440px]">
        {/* No page bar: it held only Home / Search / Seller portal links, which
            SiteHeader (lg+) and MobileAppBar carry on every page. */}
        <PageHeading
          title="Seller portal"
          description="Your listings and the enquiries on them."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/seller/account" className={secondaryButtonClass}>
                Account
              </Link>
              <Link href="/seller/listings/new" className={primaryButtonClass}>
                List a home
              </Link>
            </div>
          }
        />

        <SummaryStrip label="Totals" items={cards.map((card) => ({ label: card.label, value: card.ready ? card.value : null }))} />

        <section className={panelClass}>
          {/* No "Manage" button: it opened the new-listing form, the same
              place as "List a home" above. There is no edit screen yet. */}
          <h2 className="mb-4 text-lg font-semibold text-slate-900 dark:text-white">Your listings</h2>

          {loadState === "loading" && (
            <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Loading your listings…</p>
          )}

          {loadState === "error" && (
            <p role="alert" className="rounded-control border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
              Your listings couldn&rsquo;t be loaded. Check your connection and refresh the page.
            </p>
          )}

          {loadState === "ready" && listings.length === 0 && (
            <div className="rounded-control border border-dashed border-slate-300 p-6 text-center dark:border-white/15">
              <p className="font-semibold text-slate-900 dark:text-white">You haven&rsquo;t listed a home yet.</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Add photos, the price and the details, then publish.
              </p>
              <Link
                href="/seller/listings/new"
                className="pill mt-4 inline-flex bg-[var(--brand-teal-deep)] font-semibold text-white hover:bg-[var(--brand-teal-hover)] dark:bg-emerald-700 dark:hover:bg-emerald-800"
              >
                List a home
              </Link>
            </div>
          )}

          {loadState === "ready" && listings.length > 0 && (
            <ul className="space-y-3">
              {listings.map((item) => {
                // Only public listings have a page to open; a draft or one
                // waiting for review would 404.
                const isPublic = (PUBLIC_LISTING_STATUSES as readonly string[]).includes(item.status);
                const bill = packageOf.get(item.id);
                const paymentDue = bill && ((item.status === "Approved" && item.waitingFor === "payment") || (item.status === "Paused" && item.pausedBy === "payment"));
                return (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-slate-200 bg-[#f4f7f7] dark:bg-surface-ink/70 dark:border-white/10 p-3.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">{item.title}</p>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 font-medium">
                        {item.price}
                        {views ? ` · ${countOf(views.get(item.id) ?? 0, "view")} in 30 days` : ""}
                      </p>
                      {paymentDue ? (
                        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                          {bill.itemName}: {bill.label}.{" "}
                          <Link href={`/seller/listings/${item.id}`} className="tap-44 relative font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300">
                            {bill.canUpload ? "Upload proof of payment" : "See the payment"}
                            <span className="sr-only"> for {item.title}</span>
                          </Link>
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <AgeChip {...statusView(item)} />
                      <Link
                        href={`/seller/listings/${item.id}`}
                        className="tap-44 relative text-sm font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300"
                      >
                        Performance<span className="sr-only"> of {item.title}</span>
                      </Link>
                      {!CLOSED_LISTING_STATUSES.includes(item.status) && (
                        <Link
                          href={`/seller/listings/${item.id}/edit?from=portal`}
                          className="tap-44 relative text-sm font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300"
                        >
                          Edit<span className="sr-only"> {item.title}</span>
                        </Link>
                      )}
                      {isPublic && (
                        <Link
                          href={`/property/${item.id}`}
                          className="tap-44 relative text-sm font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300"
                        >
                          Public page<span className="sr-only"> of {item.title}</span>
                        </Link>
                      )}
                      <ListingActionsMenu compact listing={item} basePath="/seller/listings" from="portal" onChanged={() => void reloadListings()} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Enquiries on the owner's listings. Before this, a buyer's message
            on a private listing reached agents and admins but never the
            seller (no ownerId on the enquiry, and the rules did not let an
            owner read it). */}
        <section
          aria-labelledby="enquiries-heading"
          className={`mt-6 ${panelClass}`}
        >
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="enquiries-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
              Enquiries
            </h2>
            {inbox.state === "ready" && newInquiries > 0 ? (
              <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">{newInquiries} new</p>
            ) : null}
          </div>
          {/* Each new enquiry is also e-mailed to the owner (notify.ts, since
              18 Nov), unless they turned it off on /alerts. No SMS yet. */}
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
            Messages and viewing requests from buyers. Each new one is also e-mailed to you; you can turn that off on{" "}
            <Link href="/alerts" className="font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300">
              Alerts &amp; e-mails
            </Link>
            .
          </p>

          <EnquiryList {...inbox} emptyMessage="No enquiries yet. When a buyer messages you or asks to view one of your homes, it shows here." />
        </section>

        {/* Online tenancy applications, when this owner lets out a home. */}
        <TenancyApplications uid={user === undefined ? undefined : (user?.uid ?? null)} />
      </div>
    </main>
    </RoleGuard>
  );
}
