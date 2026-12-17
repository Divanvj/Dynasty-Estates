"use client";

import ExpandableSearchPanel from "@/components/expandable-search-panel";

export default function HomeHeroSearch() {
  return (
    <div className="mx-auto w-full max-w-4xl">
      {/*
        The AI Search teaser banner stood here: a full bordered panel, emerald,
        with its own primary-weight CTA, directly above the search bar.

        It was removed because the hero offered three ways to start the same
        task — this banner, the search bar, and the chip row below — each
        presented as a peer. A visitor who has to choose between three entry
        points before typing anything has been given a decision instead of a
        search. AI Search keeps its place in the top navigation; it just stops
        competing with the field it sits on top of.
      */}

      {/* The one way to search from this page. "buy" (For Sale) is the
          default per the Improvement Notes: the platform leads with sales; after
          that it is whatever the visitor last chose (lib/search-intent.ts). */}
      {/* hero-lift: a soft shadow under the bar, so it floats above the photo. */}
      <div className="hero-lift relative z-50">
        {/* aiSearchToggle (owner, 15 Dec 2026): "AI Search" in place of
            Filters turns this bar into a prompt field. Filters are still one
            click away: clicking the bar opens the panel with all of them. */}
        <ExpandableSearchPanel
          defaultIntent="buy"
          followRememberedIntent
          placeholder="Suburb or city"
          aiSearchToggle
        />
      </div>

      {/* The "Popular in SA" chip row (Johannesburg, Cape Town, Pretoria
          East, Solar & Inverter, Security Estate) stood here. Removed by the
          owner with the photo hero (25 Nov 2026): the search bar is the one
          thing under the headline. The chips' only state was the For Sale /
          To Rent choice they sent along, so that listener went with them. */}
    </div>
  );
}
