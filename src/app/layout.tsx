import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/auth-provider";
import MobileAppBar from "@/components/mobile-app-bar";
import MobileNav from "@/components/mobile-nav";
import { MaintenanceBanner } from "@/components/platform-status";
import SiteChrome from "@/components/site-chrome";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";
import VerifyEmailBanner from "@/components/verify-email-banner";
import ListingImpressions from "@/components/listing-impressions";
import TelemetryReporter from "@/components/telemetry-reporter";
import ShowcaseGateSync from "@/components/showcase-gate-sync";
import TestRoleDock from "@/components/test-role-switcher";
import { ChevronDownIcon } from "@/components/icons";
import { ThemeProvider } from "@/components/theme-provider";
import { jsonLd } from "@/lib/json-ld";
import { isShowcase } from "@/lib/site-mode";
import { SITE_URL } from "@/lib/site-url";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// viewportFit: "cover" is what makes env(safe-area-inset-*) resolve, so the
// bottom nav clears the home indicator on modern phones.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// `metadataBase` is what lets Next resolve og:image to an absolute URL. Without
// it the generated card below is emitted as a relative path, which no scraper
// will fetch — the reason every page shared from this site produced a blank
// preview card.
/**
 * Organization and WebSite structured data (tracker 2.23): the site's name,
 * logo and contact address, and the sitelinks search box, which opens /search
 * with the words typed (search-content.tsx reads `q` as places).
 */
const SITE_SCHEMA = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Dynasty Estates",
    url: SITE_URL,
    logo: `${SITE_URL}/dynasty-logo.png`,
    email: "info@dynastyestates.co.za",
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Dynasty Estates",
    url: SITE_URL,
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  },
];

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Property for sale and to rent in South Africa | Dynasty Estates",
    template: "%s | Dynasty Estates",
  },
  // The previous description — "Luxury property discovery interface inspired by
  // premium modern real-estate experiences" — described the interface, and
  // credited an inspiration, in the sentence Google shows to a buyer.
  description:
    "Search homes for sale and to rent across South Africa. Filter by suburb, price, bedrooms and energy resilience, and speak to the agent directly.",
  applicationName: "Dynasty Estates",
  openGraph: {
    type: "website",
    siteName: "Dynasty Estates",
    locale: "en_ZA",
    title: "Property for sale and to rent in South Africa | Dynasty Estates",
    description:
      "Search homes for sale and to rent across South Africa, with solar and energy-resilience details on every listing.",
  },
  twitter: { card: "summary_large_image" },
  icons: {
    icon: [
      { url: "/dynasty-app-icon.png", type: "image/png" },
    ],
    apple: [
      { url: "/dynasty-app-icon.png" },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/*
          A plain <script>, not next/script. This has to execute synchronously
          before first paint or the page flashes the wrong theme, and
          next/script's `beforeInteractive` explicitly does not block paint —
          it also renders through a client component, which makes React 19 warn
          that scripts inside components never execute on the client. RootLayout
          is a Server Component, so this is emitted straight into the HTML and
          runs where it needs to.

          Keep the storage key and the `dark` class in step with
          src/components/theme-provider.tsx.
        */}
        <script
          id="dynasty-theme-init"
          dangerouslySetInnerHTML={{
            __html: `(function() {
              try {
                var stored = localStorage.getItem("dynasty_theme");
                var prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
                // No stored preference means Auto: follow the device. See
                // DEFAULT_THEME in src/components/theme-provider.tsx, which must
                // agree with this line or the page paints twice. Only an explicit
                // "light" or "dark" overrides the device.
                var followDevice = stored !== "light" && stored !== "dark";
                var isDark = stored === "dark" || (followDevice && prefersDark);
                if (isDark) {
                  document.documentElement.classList.add("dark");
                } else {
                  document.documentElement.classList.remove("dark");
                }
              } catch (e) {}
            })();`,
          }}
        />
        {/* Who runs the site and how to search it, for search engines (tracker 2.23). */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(SITE_SCHEMA) }} />
      </head>
      <body
        suppressHydrationWarning
        /* The bottom padding reserves room for the fixed tab bar. It read a
           hardcoded 68px against a bar that measured 63, so every phone page
           ended in 5px of dead space; it now derives from the same variable
           the bar is sized from. */
        className="min-h-full bg-[var(--background)] text-[var(--foreground)] transition-colors duration-300 antialiased pb-[calc(var(--dyn-mobile-nav-h)+env(safe-area-inset-bottom))] lg:pb-0"
      >
        {/* Keyboard and screen-reader users jump past the header and menus
            (tracker 2.26). Hidden until it has focus (the first Tab on any
            page), then shown as a pill in the bottom-right corner (owner,
            9 Dec): clear of the header and of the developer dock on the left,
            and above the phone tab bar. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:right-4 focus:bottom-[calc(var(--dyn-mobile-nav-h)+env(safe-area-inset-bottom)+16px)] focus:z-[100] focus:inline-flex focus:items-center focus:gap-2 focus:rounded-full focus:bg-[var(--brand-teal-deep)] focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-white focus:shadow-[0_14px_34px_rgba(7,57,58,0.35)] focus:outline-none focus:ring-2 focus:ring-white/80 focus:ring-offset-2 focus:ring-offset-[var(--brand-teal-deep)] lg:focus:right-6 lg:focus:bottom-6 dark:focus:ring-white/30"
        >
          Skip to content
          <ChevronDownIcon className="h-4 w-4" />
        </a>
        <ThemeProvider>
          <AuthProvider>
            {/* Before `{children}`, so the sticky bar pins to the top of the
                document rather than to whatever the first page section is.
                Below `lg` only. From `lg` up, SiteHeader is the one header
                on every page (UX Phase 3). */}
            <TelemetryReporter />
            {/* The private showcase only: keeps its entry pass in step with
                the sign-in (src/proxy.ts closes every page without one). */}
            {isShowcase() ? <ShowcaseGateSync /> : null}
            <ListingImpressions />
            <MaintenanceBanner />
            {/* Signed-in accounts that haven't confirmed their e-mail (S1-6). */}
            <VerifyEmailBanner />
            <MobileAppBar />
            {/* SiteChrome hides the desktop header on /console, which draws
                its own sidebar shell. */}
            <SiteChrome>
              <SiteHeader />
            </SiteChrome>
            {/* Where "Skip to content" lands; the page's own content follows. */}
            <div id="main-content" tabIndex={-1} className="scroll-mt-24 outline-none" />
            {children}
            {/* One footer under every page (hidden on the console, sign-in and
                map search, which fill the screen with their own frame). */}
            <SiteFooter />
            <MobileNav />
            {/* Developer accounts only: switch the account's role for testing. */}
            <TestRoleDock />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
