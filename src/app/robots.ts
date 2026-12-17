import { MetadataRoute } from "next";

import { isShowcase } from "@/lib/site-mode";
import { SITE_URL } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  // The private showcase is closed to every crawler and lists no sitemap
  // (spec 2026-12-17-showcase-design.md, 7.2).
  if (isShowcase()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/search",
          "/property/",
          "/for-sale",
          "/for-sale/",
          "/to-rent",
          "/to-rent/",
          "/calculators",
          "/insights",
          "/agents",
          "/legal/privacy",
        ],
        disallow: [
          "/admin",
          "/admin/*",
          "/agent",
          "/agent/*",
          "/seller",
          "/seller/*",
          "/saved",
          "/saved/*",
          "/inquiries",
          "/inquiries/*",
          "/collections",
          "/collections/*",
          "/compare",
          "/compare/*",
          "/api/",
          "/api/*",
          "/auth",
          "/auth/*",
          "/*?*minPrice=*", // Prevent combinatorial query param crawl traps
          "/*?*maxPrice=*",
          "/*?*beds=*",
          "/*?*baths=*",
          "/*?*parking=*",
          "/*?*furnished=*",
          "/*?*features=*",
          "/*?*sort=*",
          "/*?*view=*",
          "/*?*q=*",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

