import type { Metadata } from "next";
import RememberIntent from "@/components/remember-intent";
import PropertyGridCard from "@/components/property-grid-card";
import Link from "next/link";

import { PageHeading } from "@/components/dashboard-ui";

import { getPropertyList, southAfricanProvinces } from "@/lib/property-data";
import { absoluteUrl, SITE_URL } from "@/lib/site-url";

// The catalogue changes without a deploy (listings published, sold, removed),
// so this page is rebuilt at most every 5 minutes. Without it the build-time
// copy was served until the next deploy (found in S1-5: deleted listings
// still showed on the live home page).
export const revalidate = 300;

export const metadata: Metadata = {
  title: "Properties & Luxury Homes For Sale in South Africa",
  description:
    // No listing carries Deeds Office price history; that feed is not
    // connected. Claiming it here promises it in search results.
    "Browse freehold homes, security estates and apartments for sale across South Africa, with solar and energy-resilience details on every listing.",
  alternates: {
    canonical: absoluteUrl("/for-sale"),
  },
  openGraph: {
    title: "Properties & Luxury Homes For Sale in South Africa | Dynasty Estates",
    description:
      "Explore luxury freehold homes, high-security golf estates, and modern apartments for sale across South Africa.",
    url: absoluteUrl("/for-sale"),
    siteName: "Dynasty Estates South Africa",
    type: "website",
  },
};

export default async function ForSaleNationalPage() {
  const allProperties = await getPropertyList();
  const saleProperties = allProperties.filter((p) => p.listingType !== "rent");

  const provincesWithCounts = southAfricanProvinces
    .filter((p) => p !== "All Provinces")
    .map((prov) => {
      const count = saleProperties.filter((p) => p.province === prov).length;
      const slug = prov.toLowerCase().replace(/\s+/g, "-");
      return { name: prov, slug, count };
    });

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "For Sale", item: absoluteUrl("/for-sale") },
    ],
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-slate-900 dark:text-white">
      {/* Opening this page is choosing For Sale: home and the catalogue follow it. */}
      <RememberIntent intent="buy" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumbs" className="mb-6 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Link href="/" className="hover:text-slate-950 transition-colors dark:text-white">
            Home
          </Link>
          <span>/</span>
          <span className="text-slate-950 font-bold dark:text-white">For sale</span>
        </nav>

        <PageHeading title="Homes for sale in South Africa" description="Homes for sale in all nine provinces, with estimated transfer duty and solar and backup power details." />

        {/* Recent Listings */}
        <div>
          <h2 className="text-lg font-bold text-slate-950 dark:text-white mb-6">
            {saleProperties.length} {saleProperties.length === 1 ? "home" : "homes"} for sale
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {saleProperties.map((prop) => (
              <PropertyGridCard key={prop.id} property={prop} headingLevel="h3" />
            ))}
          </div>
        </div>
        {/* Homes first (owner's mobile review, 20 Nov). The area directory and
            the related links used to sit above the listings, pushing the first
            home 700-1,600px down a phone screen. */}
        <div className="mt-10 space-y-6">
          {/* Provincial Grid */}
          <section>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-4">
              Browse by province
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {provincesWithCounts.map((prov) => (
                <Link
                  key={prov.slug}
                  href={`/for-sale/${prov.slug}`}
                  className="group rounded-2xl border border-white/80 bg-white/70 p-4 backdrop-blur-md shadow-xs hover:border-emerald-400 hover:bg-white hover:shadow-md transition-all dark:bg-surface-panel/70 dark:border-white/10 dark:hover:border-emerald-500/40"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-sm text-slate-900 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors dark:text-white">
                      {prov.name}
                    </p>
                    {/* "N active" was listing-lifecycle jargon on a page meant
                        for buyers: "active" is a status in the seller portal, not
                        a word anyone browsing provinces uses. */}
                    <span className="badge border border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300">
                      {prov.count} {prov.count === 1 ? "listing" : "listings"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Homes for sale in {prov.name}
                  </p>
                </Link>
              ))}
            </div>
          </section>
          <nav aria-label="Related pages" className="rounded-3xl border border-white/80 bg-white/50 p-6 backdrop-blur-xl dark:bg-surface-panel/70 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-slate-600 dark:text-slate-400">Also see:</span>
              <Link
                href="/to-rent"
                className="pill-sm bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors dark:border dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:border-emerald-500/40 dark:hover:text-white"
              >
                Homes to rent
              </Link>
              <Link
                href="/calculators/transfer-duty"
                className="pill-sm bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors dark:border dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:border-emerald-500/40 dark:hover:text-white"
              >
                Transfer duty calculator
              </Link>
            </div>
          </nav>
        </div>
      </main>
    </div>
  );
}
