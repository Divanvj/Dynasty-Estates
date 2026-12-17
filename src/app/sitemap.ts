import { MetadataRoute } from "next";
import { listDirectoryAgents } from "@/lib/server/agent-directory";
import { pathSlug } from "@/lib/area-pages";
import { getPropertyList, matchProvinceName } from "@/lib/property-data";
import { isShowcase } from "@/lib/site-mode";
import { SITE_URL } from "@/lib/site-url";

// The catalogue changes without a deploy (listings published, sold, removed),
// so this page is rebuilt at most every 5 minutes. Without it the build-time
// copy was served until the next deploy (found in S1-5: deleted listings
// still showed on the live home page).
export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The private showcase lists nothing (spec 2026-12-17-showcase-design.md, 7.2).
  if (isShowcase()) return [];
  const baseUrl = SITE_URL;
  const now = new Date().toISOString();

  // 1. Core Platform Pages (Canonical, indexable pages only)
  const coreRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/for-sale`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/to-rent`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/sell`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/pricing`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/calculators`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/calculators/transfer-duty`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${baseUrl}/calculators/bond-repayment`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${baseUrl}/calculators/conveyancing-fees`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${baseUrl}/insights`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/agents`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.75,
    },
    {
      url: `${baseUrl}/legal/privacy`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.4,
    },
  ];

  // 2. Individual Property Detail Pages
  let properties: Awaited<ReturnType<typeof getPropertyList>> = [];
  try {
    properties = await getPropertyList();
  } catch (error) {
    console.error("Sitemap could not load listings; emitting static routes only:", error);
  }
  const propertyRoutes: MetadataRoute.Sitemap = properties.map((property) => ({
    url: `${baseUrl}/property/${property.slug}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.8,
  }));

  // 3. Area pages, only where homes are listed (tracker 2.23). An area with
  // no homes is not indexed (see lib/area-pages.ts), so listing it here would
  // send search engines to pages they are then told to skip. That is also why
  // a for-sale home no longer adds its city's to-rent page, and why there are
  // no fallback cities when the catalogue is empty.
  const provinceSet = new Set<string>();
  const citySet = new Set<string>(); // "type:province:city"

  for (const p of properties) {
    const provName = p.province ? matchProvinceName(p.province) : null;
    if (!provName) continue;
    const type = p.listingType === "rent" ? "to-rent" : "for-sale";
    const provSlug = pathSlug(provName);
    provinceSet.add(`${type}:${provSlug}`);
    if (p.city) citySet.add(`${type}:${provSlug}:${pathSlug(p.city)}`);
  }

  const provinceRoutes: MetadataRoute.Sitemap = Array.from(provinceSet).map((entry) => {
    const [type, prov] = entry.split(":");
    return {
      url: `${baseUrl}/${type}/${prov}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.85,
    };
  });

  const cityRoutes: MetadataRoute.Sitemap = Array.from(citySet).map((entry) => {
    const [type, prov, city] = entry.split(":");
    return {
      url: `${baseUrl}/${type}/${prov}/${city}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8,
    };
  });

  // Real agents only (tracker 2.2); without the Admin SDK (a build with no
  // credentials) the sitemap simply leaves them out.
  const agents = await listDirectoryAgents().catch(() => []);
  const agentRoutes: MetadataRoute.Sitemap = agents.map((agent) => ({
    url: `${baseUrl}/agents/${agent.slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.75,
  }));

  return [...coreRoutes, ...agentRoutes, ...provinceRoutes, ...cityRoutes, ...propertyRoutes];
}

