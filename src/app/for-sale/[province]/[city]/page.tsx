import type { Metadata } from "next";
import RememberIntent from "@/components/remember-intent";
import PropertyGridCard from "@/components/property-grid-card";
import Link from "next/link";

import { PageHeading } from "@/components/dashboard-ui";

import { getPropertyList } from "@/lib/property-data";
import { getListingsByLocation, enrichedListingToPropertyRecord } from "@/lib/server/property-service";
import { absoluteUrl, SITE_URL } from "@/lib/site-url";

// The catalogue changes without a deploy (listings published, sold, removed),
// so this page is rebuilt at most every 5 minutes. Without it the build-time
// copy was served until the next deploy (found in S1-5: deleted listings
// still showed on the live home page).
export const revalidate = 300;

function capitalize(str: string): string {
  return str
    .split(/[-_ ]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ province: string; city: string }>;
}): Promise<Metadata> {
  const { province, city } = await params;
  const provName = capitalize(province);
  const cityName = capitalize(city);

  const title = `Properties For Sale in ${cityName}, ${provName}`;
  // "Deeds Office insights" removed: no registry data is connected.
  const description = `Browse homes, apartments and off-plan estates for sale in ${cityName}, ${provName}, with solar resilience and private security details.`;
  const canonicalUrl = absoluteUrl(`/for-sale/${province.toLowerCase()}/${city.toLowerCase()}`);

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${title} | Dynasty Estates`,
      description,
      url: canonicalUrl,
      siteName: "Dynasty Estates South Africa",
      type: "website",
    },
  };
}

export default async function ForSaleLocationPage({
  params,
}: {
  params: Promise<{ province: string; city: string }>;
}) {
  const { province, city } = await params;
  const provName = capitalize(province);
  const cityName = capitalize(city);
  const provSlug = province.toLowerCase();
  const citySlug = city.toLowerCase();

  const allProperties = await getPropertyList();
  const enrichedListings = getListingsByLocation({
    province: provName,
    city: cityName,
    transactionType: "sale",
    properties: allProperties,
  });

  const properties = enrichedListings.map(enrichedListingToPropertyRecord);

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "For Sale", item: absoluteUrl("/for-sale") },
      { "@type": "ListItem", position: 3, name: provName, item: absoluteUrl(`/for-sale/${provSlug}`) },
      { "@type": "ListItem", position: 4, name: cityName, item: absoluteUrl(`/for-sale/${provSlug}/${citySlug}`) },
    ],
  };

  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Properties For Sale in ${cityName}, ${provName}`,
    numberOfItems: properties.length,
    itemListElement: properties.map((prop, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: prop.title,
      url: absoluteUrl(`/property/${prop.slug}`),
    })),
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-slate-900 dark:text-white">
      {/* Opening this page is choosing For Sale: home and the catalogue follow it. */}
      <RememberIntent intent="buy" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListSchema) }}
      />
      <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
        {/* Breadcrumbs Navigation */}
        <nav aria-label="Breadcrumbs" className="mb-6 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Link href="/" className="hover:text-slate-950 transition-colors dark:text-white">
            Home
          </Link>
          <span>/</span>
          <Link href="/for-sale" className="hover:text-slate-950 transition-colors dark:text-white">
            For sale
          </Link>
          <span>/</span>
          <Link href={`/for-sale/${provSlug}`} className="hover:text-slate-950 transition-colors dark:text-white">
            {provName}
          </Link>
          <span>/</span>
          <span className="text-slate-950 font-bold dark:text-white">{cityName}</span>
        </nav>

        <PageHeading title={`Homes for sale in ${cityName}, ${provName}`} description={`Homes for sale in ${cityName}, with floor plans, virtual tours and estimated transfer duty where available.`} />

        {/* Listings Grid */}
        {properties.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {properties.map((prop) => (
              <PropertyGridCard key={prop.id} property={prop} headingLevel="h2" />
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-white/80 bg-white/60 p-12 text-center backdrop-blur-xl dark:bg-surface-panel/80 dark:border-white/10 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">No homes for sale in {cityName} at the moment</h3>
            <p className="mt-1 text-xs text-slate-600 max-w-md mx-auto dark:text-slate-400">
              Have a look at homes in the rest of the country.
            </p>
            <Link
              href="/search?intent=buy"
              className="pill mt-4 gap-1.5 bg-[var(--brand-teal-deep)] font-bold text-white dark:bg-emerald-700 dark:text-white dark:border dark:border-emerald-500/50 dark:shadow-[0_0_15px_rgba(16,185,129,0.35)]"
            >
              Browse homes
            </Link>
          </div>
        )}
        {/* Homes first (owner's mobile review, 20 Nov). The area directory and
            the related links used to sit above the listings, pushing the first
            home 700-1,600px down a phone screen. */}
        <div className="mt-10 space-y-6">
          <nav aria-label="Related pages" className="rounded-3xl border border-white/80 bg-white/50 p-6 backdrop-blur-xl dark:bg-surface-panel/70 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-slate-600 dark:text-slate-400">Also see:</span>
              <Link
                href={`/to-rent/${province.toLowerCase()}/${city.toLowerCase()}`}
                className="pill-sm bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors dark:border dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:border-emerald-500/40 dark:hover:text-white"
              >
                Homes to rent in {cityName}
              </Link>
              <Link
                href="/calculators/transfer-duty"
                className="pill-sm bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors dark:border dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:border-emerald-500/40 dark:hover:text-white"
              >
                Transfer duty calculator
              </Link>
              <Link
                href="/calculators/bond-repayment"
                className="pill-sm bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors dark:border dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:border-emerald-500/40 dark:hover:text-white"
              >
                Bond repayment calculator
              </Link>
              <Link
                href="/insights"
                className="pill-sm bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors dark:border dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:border-emerald-500/40 dark:hover:text-white"
              >
                Market insights
              </Link>
            </div>
          </nav>
        </div>
      </main>
    </div>
  );
}

