import type { DayStats } from "./listing-stats";

/**
 * The listing funnel on the agent dashboard (tracker 2.19): how often a
 * listing was shown in a search, map or home list, opened from one, enquired
 * about, and taken to a viewing.
 *
 * Pure, with only a type import: tests/listing-funnel.test.mjs runs it under
 * plain Node.
 */

/** The first SAST day impressions and clicks were counted. */
export const FUNNEL_COUNTING_SINCE = "2026-12-16";

/** An enquiry as the funnel needs it (SellerInquiry has these fields). */
export type FunnelEnquiry = { propertyId: string; status: string; createdAt: Date | null };

export type ListingFunnel = {
  /** The first day counted: the window's start, or the day counting began if later. */
  since: string;
  shown: number;
  opened: number;
  enquiries: number;
  /** Enquiries that reached a viewing (booked, offer made or won). */
  viewings: number;
  /** Every view of the listing page, from a list or not (shared links, Google). */
  views: number;
  /** Opened as a whole percentage of shown; null when it was never shown. */
  openRate: number | null;
};

const REACHED_VIEWING = new Set(["viewing", "offer", "won"]);

/** The SAST calendar day of an instant (South Africa is UTC+2 all year). */
function sastDay(at: Date): string {
  return new Date(at.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * The funnel from `since` (a SAST day) to now, for one listing or, with no
 * `listingId`, every listing. Messages sent from the agent directory
 * (propertyId "agent:…") are not about a listing and are left out.
 */
export function listingFunnel(
  rows: DayStats[],
  enquiries: FunnelEnquiry[],
  opts: { since: string; listingId?: string | null },
): ListingFunnel {
  const since = opts.since > FUNNEL_COUNTING_SINCE ? opts.since : FUNNEL_COUNTING_SINCE;
  const forListing = (id: string) => (opts.listingId ? id === opts.listingId : !id.startsWith("agent:"));
  const counted = rows.filter((row) => row.date >= since && forListing(row.listingId));
  const asked = enquiries.filter((e) => e.createdAt && sastDay(e.createdAt) >= since && forListing(e.propertyId));
  const total = (pick: (row: DayStats) => number) => counted.reduce((sum, row) => sum + pick(row), 0);
  const shown = total((row) => row.impressions);
  const opened = total((row) => row.clicks);
  return {
    since,
    shown,
    opened,
    enquiries: asked.length,
    viewings: asked.filter((e) => REACHED_VIEWING.has(e.status)).length,
    views: total((row) => row.views),
    openRate: shown > 0 ? Math.round((opened / shown) * 100) : null,
  };
}
