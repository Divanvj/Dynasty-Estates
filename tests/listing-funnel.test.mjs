// Funnel tracking (tracker 2.19): listings shown in search, map and home lists
// (impressions) and opened from them (clicks), counted with the other listing
// statistics, and the funnel the agent dashboard draws from them.
import assert from "node:assert/strict";

import {
  EVENT_FIELD,
  isBotVisitor,
  LISTING_EVENTS,
  MAX_IMPRESSION_BATCH,
  parseTrackBody,
  seriesFor,
  sumStats,
} from "../src/lib/listing-stats.ts";
import { FUNNEL_COUNTING_SINCE, listingFunnel } from "../src/lib/listing-funnel.ts";

// --- The two new events, counted in their own fields.
assert.ok(LISTING_EVENTS.includes("impression") && LISTING_EVENTS.includes("click"));
assert.equal(EVENT_FIELD.impression, "impressions");
assert.equal(EVENT_FIELD.click, "clicks");

const day = (date, d = {}) => ({ date, listingId: "L1", views: 0, saves: 0, contactClicks: 0, impressions: 0, clicks: 0, ...d });
assert.deepEqual(seriesFor([], ["2026-12-16"]), [day("2026-12-16", { listingId: "" })], "a missing day is all zeros, impressions and clicks included");
assert.deepEqual(
  sumStats([day("2026-12-16", { impressions: 10, clicks: 2, views: 3 }), day("2026-12-17", { impressions: 5, clicks: 1 })]),
  { views: 3, saves: 0, contactClicks: 0, impressions: 15, clicks: 3 },
);

// --- What /api/track accepts.
assert.deepEqual(parseTrackBody(JSON.stringify({ listingId: "abc", event: "view" })), { event: "view", listingIds: ["abc"] });
assert.deepEqual(parseTrackBody(JSON.stringify({ listingId: "abc", event: "click" })), { event: "click", listingIds: ["abc"] });
assert.deepEqual(
  parseTrackBody(JSON.stringify({ event: "impression", listingIds: ["a", "b", "a"] })),
  { event: "impression", listingIds: ["a", "b"] },
  "a batch of impressions, each listing once",
);
const ids = Array.from({ length: MAX_IMPRESSION_BATCH + 1 }, (_, i) => `id${i}`);
assert.equal(MAX_IMPRESSION_BATCH, 30);
assert.equal(parseTrackBody(JSON.stringify({ event: "impression", listingIds: ids })), null, "too many in one batch");
assert.equal(parseTrackBody(JSON.stringify({ event: "impression", listingIds: [] })), null, "an empty batch");
assert.equal(parseTrackBody(JSON.stringify({ event: "impression", listingIds: ["ok", "not/ok"] })), null, "a bad id spoils the batch");
assert.equal(parseTrackBody(JSON.stringify({ event: "view", listingIds: ["a", "b"] })), null, "only impressions come in batches");
assert.equal(parseTrackBody(JSON.stringify({ event: "impression", listingIds: "a" })), null);
assert.equal(parseTrackBody(JSON.stringify({ listingId: "abc", event: "like" })), null, "an unknown event");
assert.equal(parseTrackBody(JSON.stringify({ listingId: "../x", event: "view" })), null, "not a document id");
assert.equal(parseTrackBody("{not json"), null);
assert.equal(parseTrackBody("null"), null);
assert.equal(parseTrackBody(JSON.stringify([1, 2])), null);

// --- The funnel: shown in a list, opened from one, enquiries, viewings.
assert.equal(FUNNEL_COUNTING_SINCE, "2026-12-16");
const rows = [
  day("2026-12-15", { impressions: 99, clicks: 99, views: 99 }), // before counting began: left out
  day("2026-12-16", { impressions: 40, clicks: 6, views: 9 }),
  day("2026-12-20", { impressions: 60, clicks: 4, views: 5 }),
  day("2026-12-20", { listingId: "L2", impressions: 100, clicks: 10, views: 12 }),
];
const at = (iso) => new Date(iso);
const enquiries = [
  { propertyId: "L1", status: "new", createdAt: at("2026-12-17T08:00:00Z") },
  { propertyId: "L1", status: "viewing", createdAt: at("2026-12-18T08:00:00Z") },
  { propertyId: "L1", status: "won", createdAt: at("2026-12-19T08:00:00Z") },
  { propertyId: "L1", status: "lost", createdAt: at("2026-12-19T09:00:00Z") },
  { propertyId: "L1", status: "viewing", createdAt: at("2026-12-10T08:00:00Z") }, // before the window
  { propertyId: "L1", status: "viewing", createdAt: null }, // no date: can't be placed
  { propertyId: "L2", status: "offer", createdAt: at("2026-12-20T08:00:00Z") },
  { propertyId: "agent:me", status: "new", createdAt: at("2026-12-20T08:00:00Z") }, // a message from the agent directory, not a listing
];

const one = listingFunnel(rows, enquiries, { since: "2026-11-21", listingId: "L1" });
assert.deepEqual(one, { since: "2026-12-16", shown: 100, opened: 10, enquiries: 4, viewings: 2, views: 14, openRate: 10 },
  "one listing, from the day counting began (the window started earlier)");

const all = listingFunnel(rows, enquiries, { since: "2026-11-21" });
assert.deepEqual(all, { since: "2026-12-16", shown: 200, opened: 20, enquiries: 5, viewings: 3, views: 26, openRate: 10 }, "every listing");

const later = listingFunnel(rows, enquiries, { since: "2026-12-18", listingId: "L1" });
assert.equal(later.since, "2026-12-18", "a window that starts after counting began");
assert.deepEqual([later.shown, later.opened, later.enquiries, later.viewings], [60, 4, 3, 2]);

// An enquiry made late on the 17th by South African time (UTC+2) is on the 18th there.
const sast = listingFunnel([], [{ propertyId: "L1", status: "new", createdAt: at("2026-12-17T22:30:00Z") }], { since: "2026-12-18", listingId: "L1" });
assert.equal(sast.enquiries, 1);

assert.equal(listingFunnel([], [], { since: "2026-12-16" }).openRate, null, "nothing shown: no rate");
assert.equal(listingFunnel([day("2026-12-16", { impressions: 3, clicks: 1 })], [], { since: "2026-12-16" }).openRate, 33);

// Bots (one rule for the server and the browser). On live, App Hosting's front
// end hands the server its own user agent, so the browser checks too: crawlers
// that run the page (Googlebot renders it) must not count as visitors.
const GOOGLEBOT_RENDERER = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36";
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
assert.equal(isBotVisitor({ userAgent: GOOGLEBOT_RENDERER }), true, "Googlebot's renderer");
assert.equal(isBotVisitor({ userAgent: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)" }), true);
assert.equal(isBotVisitor({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36" }), true);
assert.equal(isBotVisitor({ userAgent: "WhatsApp/2.23.20.0" }), true, "link previews");
assert.equal(isBotVisitor({ userAgent: "" }), true, "no user agent");
assert.equal(isBotVisitor({ userAgent: CHROME, webdriver: true }), true, "a browser driven by automation");
assert.equal(isBotVisitor({ userAgent: CHROME }), false);
assert.equal(isBotVisitor({ userAgent: CHROME, webdriver: false }), false);
assert.equal(isBotVisitor({ userAgent: IPHONE, webdriver: false }), false);

console.log("listing funnel: all passed");
