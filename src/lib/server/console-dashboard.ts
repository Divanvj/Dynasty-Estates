// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { avgFirstReplyHours, dailyCounts, needsReply, stageCounts } from "@/lib/enquiry-metrics";
import { lastDays } from "@/lib/listing-stats";
import { PUBLIC_LISTING_STATUSES } from "@/lib/types/domain";

import { accountRole } from "./claims";
import { listAllUsers, readCollection, toMillis } from "./console-data";
import { adminDb } from "./firebase-admin";

/*
  The console dashboard's People & Enquiries and Listings rows (design
  2026-12-04). Counts, stages and times only: no name, e-mail, phone number or
  message text is read into the response.
*/

const DAY_MS = 24 * 60 * 60 * 1000;

/** Applications are filed as "submitted"; on the dashboard that is the same stage as a new enquiry. */
const formStatus = (s: unknown) => (s === "submitted" || s == null || s === "" ? "new" : String(s));

export async function getDashboard() {
  const now = Date.now();
  const days60 = lastDays(60, now);

  const [users, inquiries, applications, practitioners, properties, stats] = await Promise.all([
    listAllUsers(),
    readCollection("inquiries"),
    readCollection("applications"),
    readCollection("practitioners"),
    readCollection("properties"),
    adminDb().collection("listing_stats").where("date", ">=", days60[0]).select("date", "views").get(),
  ]);

  // ---- people
  const withEmail = users.filter((u) => u.email);
  const byRole: Record<string, number> = {};
  for (const u of users) {
    const role = accountRole(u.customClaims) ?? "none";
    byRole[role] = (byRole[role] ?? 0) + 1;
  }
  const people = {
    total: users.length,
    newDaily: dailyCounts(
      users.map((u) => toMillis(u.metadata.creationTime)).filter((t): t is number => t !== null),
      30,
      now,
    ),
    confirmedPct: withEmail.length ? Math.round((withEmail.filter((u) => u.emailVerified).length / withEmail.length) * 100) : null,
    byRole,
    agentsWaiting: practitioners.docs.filter((d) => (d.data.status ?? "pending") === "pending").length,
  };

  // ---- forms (enquiries and applications together)
  const forms = [...inquiries.docs, ...applications.docs].map((d) => ({
    status: formStatus(d.data.status),
    createdAt: toMillis(d.data.createdAt),
    firstRespondedAt: toMillis(d.data.firstRespondedAt),
  }));
  const formTimes = forms.map((f) => f.createdAt).filter((t): t is number => t !== null);
  const formsBlock = {
    thisWeek: formTimes.filter((t) => t > now - 7 * DAY_MS && t <= now).length,
    lastWeek: formTimes.filter((t) => t > now - 14 * DAY_MS && t <= now - 7 * DAY_MS).length,
    stages: stageCounts(forms),
    avgFirstReplyHours: avgFirstReplyHours(forms),
    needsReply: needsReply(forms, now),
  };

  // ---- listings
  const publicStatuses = PUBLIC_LISTING_STATUSES as readonly string[];
  const isPublic = properties.docs.filter((d) => publicStatuses.includes(String(d.data.status ?? "")));
  const viewsByDay = new Map<string, number>();
  for (const doc of stats.docs) {
    const date = String(doc.get("date") ?? "");
    viewsByDay.set(date, (viewsByDay.get(date) ?? 0) + (Number(doc.get("views")) || 0));
  }
  const views = days60.map((d) => viewsByDay.get(d) ?? 0);
  const listings = {
    live: isPublic.filter((d) => d.data.example !== true).length,
    examples: isPublic.filter((d) => d.data.example === true).length,
    viewsDaily: views.slice(30),
    viewsPrevDaily: views.slice(0, 30),
    days: days60.slice(30),
    enquiriesDaily: dailyCounts(
      inquiries.docs.map((d) => toMillis(d.data.createdAt)).filter((t): t is number => t !== null),
      14,
      now,
    ),
  };

  return {
    generatedAt: new Date(now).toISOString(),
    capped: [inquiries, applications, practitioners, properties].some((r) => r.capped),
    people,
    forms: formsBlock,
    listings,
  };
}
