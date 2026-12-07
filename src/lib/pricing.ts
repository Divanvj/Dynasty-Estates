/**
 * Dynasty's published prices: the one source for /pricing, /sell and the
 * admin's Commercial Packages tab.
 *
 * Replaces `src/lib/billing.ts`, whose three packages (Standard R1,450,
 * Showcase R2,950, Prestige Spotlight R5,800) advertised features that do not
 * exist ("Obsidian Glass glow badge", "AI MatchScore boost", homepage banner
 * rotation, SMS alerts) beside a mock payment gateway that always reported
 * success.
 *
 * Rules these numbers must keep (scripts/check-pricing.mjs checks them):
 *  - a longer package is cheaper per day than a shorter one;
 *  - a package plus extensions never costs less than the next package up
 *    for the same or more days, so an extension cannot undercut a package;
 *  - an agent plan's price per listing falls as the plan grows.
 *
 * VAT: Dynasty is not VAT-registered (owner, 7 Dec 2026: a start-up with no
 * turnover yet; it registers as yearly turnover nears R1 million). A vendor
 * that is not registered may not charge VAT or show prices as "incl." or
 * "excl. VAT", so every price is simply the price (VAT_REGISTERED = false).
 * When Dynasty registers, set VAT_REGISTERED = true: private sellers' and
 * landlords' prices are then shown including VAT (VAT Act s65; the displayed
 * price is binding under CPA s23) and agent plans excluding VAT, labelled so.
 *
 * Nothing here is paid online yet. A request is filed with the Dynasty team
 * (support_requests, read on /admin), who invoice by hand.
 */

// No imports, on purpose: scripts/check-pricing.mjs loads this file directly
// with Node's type stripping. Format prices with formatZAR from formatters.

export const VAT_RATE = 0.15;
export const VAT_REGISTERED = false;

/** " incl. VAT" after a consumer price, or nothing while Dynasty is not VAT-registered. */
export const VAT_INCL_LABEL = VAT_REGISTERED ? " incl. VAT" : "";
/** " excl. VAT" after an agent plan's price, or nothing while Dynasty is not VAT-registered. */
export const VAT_EXCL_LABEL = VAT_REGISTERED ? " excl. VAT" : "";

export type PackageAudience = "sale" | "rent";

export type ListingPackage = {
  id: string;
  audience: PackageAudience;
  name: string;
  durationDays: number;
  /** Rand: what the consumer pays (including VAT once Dynasty is VAT-registered). */
  priceZAR: number;
  popular?: boolean;
  /** One line on who it suits. */
  note: string;
};

export type ListingExtension = {
  audience: PackageAudience;
  durationDays: number;
  priceZAR: number;
};

export type AgentPlan = {
  id: string;
  name: string;
  /** Live listings at once. `null` for Enterprise (agreed per contract). */
  liveListings: number | null;
  /** Rand per month (excluding VAT once Dynasty is VAT-registered); 0 is free. `null` means priced per agreement. */
  monthlyZAR: number | null;
  note: string;
  popular?: boolean;
};

/** Homes take about 11 to 12 weeks to sell nationally (2026), so a sale
 *  package starts at 30 days. Rentals let faster; their packages are shorter. */
export const listingPackages: ListingPackage[] = [
  { id: "sell-30", audience: "sale", name: "Sell 30", durationDays: 30, priceZAR: 399, note: "Testing the market, or a home priced to go quickly." },
  { id: "sell-90", audience: "sale", name: "Sell 90", durationDays: 90, priceZAR: 799, popular: true, note: "Covers the time most homes take to sell." },
  { id: "sell-180", audience: "sale", name: "Sell 180", durationDays: 180, priceZAR: 1399, note: "Six months, for a slower market or a higher price." },
  { id: "rent-14", audience: "rent", name: "Rent 14", durationDays: 14, priceZAR: 149, note: "A unit in demand that you expect to let fast." },
  { id: "rent-30", audience: "rent", name: "Rent 30", durationDays: 30, priceZAR: 249, popular: true, note: "Enough time to screen applicants and choose." },
  { id: "rent-90", audience: "rent", name: "Rent 90", durationDays: 90, priceZAR: 449, note: "A larger home, or a let further in advance." },
];

/** Only while the listing is live. */
export const listingExtensions: ListingExtension[] = [
  { audience: "sale", durationDays: 30, priceZAR: 299 },
  { audience: "rent", durationDays: 14, priceZAR: 129 },
];

/**
 * Only live listings count towards a plan: drafts, paused, sold and let do not.
 * Discovery is free (owner, 7 Dec 2026, tracker 2.15) and Starter grew from 2
 * to 5 listings so it is still worth paying for. Starter is an entry price:
 * from Solo up, a bigger plan costs less per listing (scripts/check-pricing.mjs).
 */
export const agentPlans: AgentPlan[] = [
  { id: "discovery", name: "Discovery", liveListings: 3, monthlyZAR: 0, note: "Free: try Dynasty with a few listings." },
  { id: "starter", name: "Starter", liveListings: 5, monthlyZAR: 99, note: "For a newly registered agent getting started." },
  { id: "solo", name: "Solo", liveListings: 10, monthlyZAR: 399, note: "An individual practitioner." },
  { id: "team", name: "Team", liveListings: 25, monthlyZAR: 799, popular: true, note: "A small team or a busy agent." },
  { id: "agency", name: "Agency", liveListings: 60, monthlyZAR: 1499, note: "An independent agency." },
  { id: "branch", name: "Branch", liveListings: 150, monthlyZAR: 2999, note: "An established branch." },
  { id: "enterprise", name: "Enterprise", liveListings: null, monthlyZAR: null, note: "Several branches, a franchise or a developer." },
];

/** What every private package includes. Only features that exist today. */
export const packageInclusions: string[] = [
  "Up to 30 photos, each checked for quality and for copies of other listings",
  "A floor plan, and a link to a 3D or video tour",
  "The True Cost of the home and its solar and water backup on the listing",
  "Enquiry and viewing-request buttons on your listing, with each enquiry in your seller portal and e-mailed to you",
  "A weekly e-mail and a printable report of your listing's views, saves and enquiries",
  "A check by our team before the listing goes live",
];

/** What every agent plan includes. Only features that exist today. */
export const planInclusions: string[] = [
  "The listing tools private sellers get: photos, floor plan, tour link",
  "The agent dashboard: your listings, their views and your enquiries",
  "Each new enquiry e-mailed to you, and a weekly report of your listings every Monday",
  "A printable report of each listing's views, saves and enquiries, to send to your seller",
  "A profile in the verified agent directory, once your PPRA registration is checked",
];

/**
 * Planned, not built. Shown on /pricing as "not available yet" with no price,
 * so the plan stays visible without selling anything that does not exist.
 */
export const plannedFeatures: { name: string; detail: string }[] = [
  { name: "Pay online", detail: "Card and instant EFT at checkout. Until then, we e-mail an invoice." },
  { name: "Boosts and featured placement", detail: "Lift a listing to the top of its suburb for a day, a week or a month." },
  { name: "WhatsApp and SMS lead alerts", detail: "A new enquiry reaches your phone the moment it arrives." },
  { name: "Intelligence Console", detail: "For agents: the full funnel from search impression to sale, and cost per lead." },
  { name: "Comparable sales and CMA reports", detail: "Price a listing against similar homes nearby." },
];

export function exclVat(amountInclVat: number): number {
  return Math.round((amountInclVat / (1 + VAT_RATE)) * 100) / 100;
}

export function inclVat(amountExclVat: number): number {
  return Math.round(amountExclVat * (1 + VAT_RATE) * 100) / 100;
}

/** Price per 30 days, for comparing packages of different lengths. */
export function perMonth(pkg: Pick<ListingPackage, "priceZAR" | "durationDays">): number {
  return Math.round((pkg.priceZAR / pkg.durationDays) * 30);
}

export function packagesFor(audience: PackageAudience): ListingPackage[] {
  return listingPackages.filter((pkg) => pkg.audience === audience);
}

export function extensionFor(audience: PackageAudience): ListingExtension | undefined {
  return listingExtensions.find((ext) => ext.audience === audience);
}

export function durationLabel(days: number): string {
  return `${days} days`;
}
