import Link from "next/link";

import HomeHeroPhoto from "@/components/home-hero-photo";
import HomeHeroSearch from "@/components/home-hero-search";
import HomeTrendingListings from "@/components/home-trending-listings";
import HomeSpotlight from "@/components/home-spotlight";
import { getPropertyList } from "@/lib/property-data";

// The catalogue changes without a deploy (listings published, sold, removed),
// so this page is rebuilt at most every 5 minutes. Without it the build-time
// copy was served until the next deploy (found in S1-5: deleted listings
// still showed on the live home page).
export const revalidate = 300;
export default async function Home() {
  // A catalogue failure must not 500 the landing page: it renders without
  // listings and the error is logged. There is no sample catalogue to fall
  // back to any more (S1-1).
  let properties: Awaited<ReturnType<typeof getPropertyList>>;
  try {
    properties = await getPropertyList();
  } catch (error) {
    console.error("Homepage catalogue query failed:", error);
    properties = [];
  }

  return (
    <main className="min-h-screen bg-transparent px-3 py-4 text-slate-900 dark:text-slate-100 md:px-6 lg:px-8">
        {/*
          Full-width picture hero. The 25 Nov version was one daylight render
          with a scroll-driven camera move and a rotating headline. Since
          15 Dec (owner) it is a slideshow of four evening photographs
          (HomeHeroPhoto), shorter, with only the For Sale / To Rent switch and
          the search bar on it. The rotating headline (HeroHeadline) is off for
          now; the page keeps its <h1> for screen readers and search engines.

          It sits outside the 1500px container, and the negative margins undo
          <main>'s padding so the pictures reach both edges. From `lg` the
          floating SiteHeader (z-[60], 98px tall with its top gap) sits over
          the pictures: -mt (98px + main's 16px top padding) pulls the hero up
          under it. Below `lg` the phone bar is sticky and solid, so the
          pictures start under it.

          z-40, the same layer the hero always had: under the header and its
          menus (z-[60]/61), over the sections below except the Spotlight,
          which overlaps its bottom edge (z-[41]). The bottom padding keeps the
          search clear of that overlap. No transform or filter on this section:
          the search panel's full-screen dialog is `fixed`, and either would
          trap it inside the hero.
        */}
        <section
          id="discover"
          className="relative z-40 -mx-3 -mt-4 md:-mx-6 lg:-mx-8 lg:-mt-[114px]"
        >
          <div className="relative isolate flex h-[clamp(440px,64svh,560px)] flex-col justify-end sm:h-[clamp(500px,66vh,620px)] lg:h-[clamp(600px,78vh,800px)]">
            <HomeHeroPhoto />
            {/* hero-rise: the switch and search rise in once as the page opens. */}
            <div className="hero-rise mx-auto w-full max-w-[1440px] px-3 pb-20 sm:px-6 sm:pb-24 md:px-8 lg:px-10 lg:pb-36">
              <h1 className="sr-only">Property for sale and to rent in South Africa</h1>

              {/* Interactive Search Component */}
              <HomeHeroSearch />

              {/*
                Two hero tiles stood here: "20 Active" and "100% Solar". Both were
                hardcoded — the first a fabricated count that would have read as
                thin at launch and odd at scale, the second a claim the catalogue
                does not substantiate. Counts belong on the results page, where
                they describe a real query. Removed per the Improvement Notes.
              */}
            </div>
          </div>
        </section>

      <div className="mx-auto max-w-[1440px]">
        {/* Spotlight — led by the viewer's own recent views, falling back to the
            catalogue's best for a first-time visitor. Was a single hardcoded
            Camps Bay listing with a stock photograph, shown to everyone. */}
        <HomeSpotlight properties={properties} overlapHero />

        <HomeTrendingListings properties={properties} />

        {/* Collections. This section used to pair a "Metros at a Glance" panel
            of growth figures typed into this file (+7.8%, +6.4%…) with two
            invented shortlists ("2 collaborators · 4 votes cast") shown to
            every visitor. Neither came from data, so both are gone; the panel
            now says what Collections does and sends people to start one.
            Market figures live on /insights, which labels them as sample. */}
        <section className="mx-auto mt-8 max-w-[1440px]">
          <div className="rounded-panel border border-emerald-500/25 bg-gradient-to-br from-[#082224] to-[#041416] p-6 text-white shadow-[0_20px_45px_rgba(4,20,22,0.35)] backdrop-blur-xl md:p-8">
            {/* `flex-wrap` + `min-w-0`: `.pill` is `flex-shrink: 0` and
                `white-space: nowrap`; without them the button overflowed its
                row at 375px and pushed the document into a horizontal scroll. */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 max-w-2xl">
                <p className="text-xs uppercase tracking-[0.2em] text-emerald-400 font-semibold">Collections</p>
                <h3 className="mt-1 text-2xl font-light text-white">Keep a shortlist</h3>
                <p className="mt-3 text-sm leading-relaxed text-emerald-100/80">
                  Save homes into collections and mark each one Love, Like or Reject as you narrow down your choice.
                </p>
              </div>
              <Link
                href="/collections"
                className="pill border border-emerald-400/40 bg-emerald-500/20 font-semibold text-emerald-200 hover:bg-emerald-500/30 transition-all"
              >
                Start a collection
              </Link>
            </div>
          </div>
        </section>

      </div>
    </main>
  );
}
