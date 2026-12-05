// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { avgFirstReplyHours, dailyCounts, needsReply, stageCounts } from "@/lib/enquiry-metrics";

import { readCollection, toMillis, type Doc } from "./console-data";

/*
  Enquiries & Forms (console design, part 2): every form people send, in one
  place. Counts, stages, reply times and which listing or agency a form is
  about. Never message text, names, e-mail addresses or phone numbers: those
  stay with the listing's owner and with admins in /admin (POPIA). A support
  message is read only to tell a package request from other support.
*/

/** As PACKAGE_REQUEST_PREFIX in src/lib/support-requests.ts (that module loads the browser SDK, so it is not imported here). */
const PACKAGE_REQUEST_PREFIX = "Package request:";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export type FormType = "enquiry" | "application" | "support" | "package" | "agent";

export const FORM_TYPES: Array<{ id: FormType; label: string; where: string }> = [
  { id: "enquiry", label: "Listing enquiries", where: "Viewings, tours and messages to a listing" },
  { id: "application", label: "Tenancy applications", where: "Applications to rent a listing" },
  { id: "support", label: "Support requests", where: "Messages from the account menu" },
  { id: "package", label: "Package requests", where: "Plans and packages asked for on /pricing" },
  { id: "agent", label: "Agent applications", where: "Agents asking to be verified" },
];

type Row = {
  id: string;
  type: FormType;
  stage: string;
  createdAt: number | null;
  firstRespondedAt: number | null;
  /** What the form is about: a listing title or an agency, never a person. */
  about: string | null;
  href: string | null;
};

/** Each collection's own "nobody has acted yet" stage, as one word. */
const waiting = (s: string) => (s === "submitted" || s === "pending" ? "new" : s);

function rows(enquiries: Doc[], applications: Doc[], support: Doc[], agents: Doc[]): Row[] {
  const out: Row[] = [];
  for (const d of enquiries) {
    out.push({
      id: d.id,
      type: "enquiry",
      stage: String(d.data.status ?? "new"),
      createdAt: toMillis(d.data.createdAt),
      firstRespondedAt: toMillis(d.data.firstRespondedAt),
      about: typeof d.data.propertyTitle === "string" ? d.data.propertyTitle : null,
      href: typeof d.data.propertyId === "string" ? `/property/${d.data.propertyId}` : null,
    });
  }
  for (const d of applications) {
    out.push({
      id: d.id,
      type: "application",
      stage: waiting(String(d.data.status ?? "submitted")),
      createdAt: toMillis(d.data.createdAt),
      firstRespondedAt: null,
      about: typeof d.data.propertyTitle === "string" ? d.data.propertyTitle : null,
      href: typeof d.data.propertyId === "string" ? `/property/${d.data.propertyId}` : null,
    });
  }
  for (const d of support) {
    const isPackage = typeof d.data.message === "string" && d.data.message.startsWith(PACKAGE_REQUEST_PREFIX);
    out.push({
      id: d.id,
      type: isPackage ? "package" : "support",
      stage: String(d.data.status ?? "new"),
      createdAt: toMillis(d.data.createdAt),
      firstRespondedAt: null,
      about: null,
      href: null,
    });
  }
  for (const d of agents) {
    out.push({
      id: d.id,
      type: "agent",
      stage: waiting(String(d.data.status ?? "pending")),
      createdAt: toMillis(d.data.submittedAt ?? d.data.createdAt),
      firstRespondedAt: toMillis(d.data.verifiedAt),
      about: typeof d.data.agencyName === "string" && d.data.agencyName ? d.data.agencyName : null,
      href: null,
    });
  }
  return out;
}

export async function getForms() {
  const now = Date.now();
  const [enquiries, applications, support, agents] = await Promise.all([
    readCollection("inquiries"),
    readCollection("applications"),
    readCollection("support_requests"),
    readCollection("practitioners"),
  ]);
  const all = rows(enquiries.docs, applications.docs, support.docs, agents.docs);

  const types = FORM_TYPES.map((t) => {
    const of = all.filter((r) => r.type === t.id);
    const times = of.map((r) => r.createdAt).filter((x): x is number => x !== null);
    const unanswered = of.filter((r) => r.stage === "new" && r.createdAt !== null).map((r) => r.createdAt as number);
    return {
      ...t,
      total: of.length,
      thisWeek: times.filter((x) => x > now - 7 * DAY_MS && x <= now).length,
      lastWeek: times.filter((x) => x > now - 14 * DAY_MS && x <= now - 7 * DAY_MS).length,
      stages: stageCounts(of.map((r) => ({ status: r.stage }))),
      // Only enquiries and agent applications record when someone first acted.
      avgFirstReplyHours: t.id === "enquiry" || t.id === "agent" ? avgFirstReplyHours(of) : null,
      needsReply: needsReply(of.map((r) => ({ status: r.stage, createdAt: r.createdAt })), now),
      oldestUnansweredAt: unanswered.length ? new Date(Math.min(...unanswered)).toISOString() : null,
    };
  });

  const recent = all
    .filter((r) => r.createdAt !== null)
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, 100)
    .map((r) => ({
      id: r.id,
      type: r.type,
      stage: r.stage,
      createdAt: new Date(r.createdAt as number).toISOString(),
      ageHours: Math.round((now - (r.createdAt as number)) / HOUR_MS),
      waiting: r.stage === "new" && now - (r.createdAt as number) > 24 * HOUR_MS,
      about: r.about,
      href: r.href,
    }));

  return {
    generatedAt: new Date(now).toISOString(),
    capped: [enquiries, applications, support, agents].some((c) => c.capped),
    totals: {
      all: all.length,
      thisWeek: types.reduce((a, t) => a + t.thisWeek, 0),
      lastWeek: types.reduce((a, t) => a + t.lastWeek, 0),
      needsReply: types.reduce((a, t) => a + t.needsReply, 0),
      daily: dailyCounts(all.map((r) => r.createdAt).filter((x): x is number => x !== null), 30, now),
    },
    types,
    recent,
  };
}
