// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import {
  ACTIVE,
  HISTORY_LIMIT,
  SEVERITY_RANK,
  STATUS_LABEL,
  SEVERITY_LABEL,
  issueDocId,
  mergeIncoming,
  type Incoming,
  type Issue,
  type IssueSeverity,
  type IssueStatus,
} from "@/lib/issues";

import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import { getErrorGroups, readCollection, toMillis, type IntegrityFinding } from "./console-data";
import { adminAuth, adminDb } from "./firebase-admin";
import { NIGHTLY_DOC } from "./platform-checks";

/*
  The Resolution Center (console design, part 3). Issues live in the
  server-only collection `issues/{id}` (no rule grants anyone access; the
  Admin SDK ignores rules). Automatic issues are raised from:
    - error groups that are not resolved (14 days),
    - support requests still "new" (title and date only: no message text or
      sender, which stay in /admin),
    - failed nightly steps (platform_config/nightly),
    - integrity findings (when a scan runs: nightly or from the console).
  The first three are synced when the Resolution Center is read (at most once
  a minute per server instance) and after each nightly run.
*/

const ISSUES = "issues";
export type IssueRow = Issue & { id: string };

function asIssue(id: string, data: Record<string, unknown>): IssueRow {
  return {
    id,
    source: data.source as Issue["source"],
    sourceRef: String(data.sourceRef ?? id),
    title: String(data.title ?? "Untitled"),
    severity: (["low", "medium", "high"].includes(String(data.severity)) ? data.severity : "medium") as IssueSeverity,
    status: (Object.keys(STATUS_LABEL).includes(String(data.status)) ? data.status : "open") as IssueStatus,
    assignee: typeof data.assignee === "string" ? data.assignee : null,
    href: typeof data.href === "string" ? data.href : null,
    createdAt: Number(data.createdAt) || 0,
    updatedAt: Number(data.updatedAt) || 0,
    lastSeenAt: Number(data.lastSeenAt) || 0,
    resolvedAt: typeof data.resolvedAt === "number" ? data.resolvedAt : null,
    occurrences: Number(data.occurrences) || 1,
    history: Array.isArray(data.history) ? (data.history as Issue["history"]) : [],
  };
}

/** Creates, reopens or updates the issue for each report. One transaction per issue. */
export async function raiseIssues(items: Incoming[]): Promise<{ created: number; reopened: number }> {
  const db = adminDb();
  let created = 0;
  let reopened = 0;
  if (!items.length) return { created, reopened };
  // One read for all of them first: most reports change nothing (still open,
  // nothing new), and only those that do need a transaction.
  const refs = items.map((item) => db.collection(ISSUES).doc(issueDocId(item.source, item.sourceRef)));
  const snaps = await db.getAll(...refs);
  const now = Date.now();
  for (const [i, item] of items.entries()) {
    const ref = refs[i];
    const snap = snaps[i];
    if (mergeIncoming(snap.exists ? asIssue(ref.id, snap.data()!) : null, item, now).action === "skip") continue;
    const action = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const result = mergeIncoming(snap.exists ? asIssue(ref.id, snap.data()!) : null, item, Date.now());
      if (result.action !== "skip") {
        const { id: _id, ...stored } = result.issue as IssueRow; // the id is the document's, not a field
        void _id;
        tx.set(ref, stored);
      }
      return result.action;
    });
    if (action === "create" || action === "reopen") {
      if (action === "create") created++;
      else reopened++;
      await recordConsoleEvent(null, action === "create" ? "issues.raised" : "issues.reopened", `${action === "create" ? "Issue raised" : "Issue reopened"}: ${item.title}`, {
        issue: ref.id,
        source: item.source,
      });
    }
  }
  return { created, reopened };
}

/** Closes active issues of one source whose item is gone (answered, fixed), with a note. */
async function closeWhere(source: Issue["source"], gone: (sourceRef: string) => boolean, note: string) {
  const snap = await adminDb().collection(ISSUES).where("source", "==", source).get();
  const now = Date.now();
  for (const doc of snap.docs) {
    const issue = asIssue(doc.id, doc.data());
    if (!ACTIVE.includes(issue.status) || !gone(issue.sourceRef)) continue;
    await doc.ref.update({
      status: "resolved",
      resolvedAt: now,
      updatedAt: now,
      history: [...issue.history, { at: now, by: "system", change: note }].slice(-HISTORY_LIMIT),
    });
    await recordConsoleEvent(null, "issues.closed", `Issue closed: ${issue.title} (${note.toLowerCase()})`, { issue: doc.id, source });
  }
}

export type NightlyStep = { id: string; label: string; ok: boolean; summary: string };

export function nightlyIncoming(steps: NightlyStep[], ranAt: number): Incoming[] {
  return steps
    .filter((s) => !s.ok)
    .map((s) => ({
      source: "job" as const,
      sourceRef: s.id,
      title: `Nightly job failed: ${s.label}`,
      severity: s.id === "health" ? ("high" as const) : ("medium" as const),
      href: "/console/maintenance?tab=nightly",
      seenAt: ranAt,
    }));
}

/** After a nightly run: an issue per failed step; a step that passed closes its open issue. */
export async function settleNightlyIssues(steps: NightlyStep[], ranAt: number) {
  await raiseIssues(nightlyIncoming(steps, ranAt));
  const passed = new Set(steps.filter((s) => s.ok).map((s) => s.id));
  await closeWhere("job", (ref) => passed.has(ref), "Passed in the latest nightly run");
}

/** Raises an issue per integrity problem, and closes those the scan no longer finds. */
export async function raiseIntegrityIssues(findings: IntegrityFinding[], ranAtMs: number) {
  const problems = findings.filter((f) => f.severity !== "info" && f.items.length > 0);
  await raiseIssues(
    problems.map((f) => ({
      source: "integrity" as const,
      sourceRef: f.check,
      title: `${f.title} (${f.items.length})`,
      severity: f.severity === "error" ? ("high" as const) : ("medium" as const),
      href: "/console/integrity",
      seenAt: ranAtMs,
    })),
  );
  const found = new Set(problems.map((f) => f.check));
  await closeWhere("integrity", (ref) => !found.has(ref), "Gone in the latest scan");
}

const SAST = { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;

async function syncNow() {
  const [errors, support, nightly] = await Promise.all([
    getErrorGroups(14),
    readCollection("support_requests"),
    adminDb().doc(NIGHTLY_DOC).get(),
  ]);

  const incoming: Incoming[] = [];
  for (const g of errors.groups) {
    if (g.resolved) continue;
    const title = `${g.test ? "Test error: " : ""}${g.name}: ${g.message}`.slice(0, 160);
    incoming.push({
      source: "error",
      sourceRef: g.fingerprint,
      title,
      severity: g.test ? "low" : g.source === "server" ? "high" : "medium",
      href: `/console/issues?tab=errors&error=${g.fingerprint}`,
      seenAt: Date.parse(g.lastSeen),
    });
  }

  const waiting = support.docs.filter((d) => d.data.status === "new");
  for (const d of waiting) {
    const at = toMillis(d.data.createdAt) ?? Date.now();
    incoming.push({
      source: "support",
      sourceRef: d.id,
      title: `Support request waiting for a reply (received ${new Intl.DateTimeFormat("en-ZA", SAST).format(at)})`,
      severity: Date.now() - at > 2 * 86_400_000 ? "high" : "medium",
      href: "/admin/support",
      seenAt: at,
    });
  }

  const run = nightly.exists ? (nightly.data() as { lastRunAt?: string; steps?: NightlyStep[] }) : null;
  if (run?.lastRunAt && Array.isArray(run.steps)) incoming.push(...nightlyIncoming(run.steps, Date.parse(run.lastRunAt)));

  await raiseIssues(incoming);
  const stillWaiting = new Set(waiting.map((d) => d.id));
  await closeWhere("support", (ref) => !stillWaiting.has(ref), "Answered in /admin");
}

let lastSync = 0;
let syncing: Promise<void> | null = null;

/** Brings automatic issues up to date; at most once a minute per server instance. */
export async function syncIssues(force = false): Promise<void> {
  if (syncing) return syncing;
  if (!force && Date.now() - lastSync < 60_000) return;
  syncing = syncNow()
    .then(() => {
      lastSync = Date.now();
    })
    .finally(() => {
      syncing = null;
    });
  return syncing;
}

// ---------------------------------------------------------------- developers

export type Developer = { uid: string; email: string | null; name: string | null };
let developersCache: { at: number; list: Developer[] } | null = null;

/** Developer accounts, for the assignee list (cached 5 minutes). */
export async function listDevelopers(): Promise<Developer[]> {
  if (developersCache && Date.now() - developersCache.at < 300_000) return developersCache.list;
  const list: Developer[] = [];
  let pageToken: string | undefined;
  do {
    const page = await adminAuth().listUsers(1000, pageToken);
    for (const u of page.users) {
      const c = u.customClaims ?? {};
      if (!u.disabled && (c.developer === true || c.role === "developer")) list.push({ uid: u.uid, email: u.email ?? null, name: u.displayName ?? null });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  developersCache = { at: Date.now(), list };
  return list;
}

// ---------------------------------------------------------------- reads

export async function listIssues() {
  await syncIssues();
  const [snap, developers] = await Promise.all([adminDb().collection(ISSUES).get(), listDevelopers()]);
  const issues = snap.docs
    .map((d) => asIssue(d.id, d.data()))
    .sort(
      (a, b) =>
        Number(ACTIVE.includes(b.status)) - Number(ACTIVE.includes(a.status)) ||
        SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
        b.lastSeenAt - a.lastSeenAt,
    )
    .slice(0, 400);
  return { issues, developers };
}

/** For the bell: active issues assigned to this developer, and active high ones. */
export async function issueSummary(uid: string) {
  const snap = await adminDb().collection(ISSUES).where("status", "in", ACTIVE).get();
  const active = snap.docs.map((d) => asIssue(d.id, d.data()));
  return {
    active: active.length,
    high: active.filter((i) => i.severity === "high").length,
    mine: active.filter((i) => i.assignee === uid).map((i) => ({ id: i.id, title: i.title, severity: i.severity })),
  };
}

// ---------------------------------------------------------------- writes

export class IssueInputError extends Error {}

export type IssuePatch = { status?: IssueStatus; assignee?: string | null; severity?: IssueSeverity; note?: string };

async function setErrorGroupResolved(fingerprint: string, resolved: boolean, caller: ConsoleCaller) {
  if (!/^[0-9a-f]{16}$/.test(fingerprint)) return;
  await adminDb()
    .collection("app_error_groups")
    .doc(fingerprint)
    .set({ resolved, resolvedAt: new Date(), resolvedBy: caller.email ?? caller.uid }, { merge: true });
}

export async function updateIssue(id: string, patch: IssuePatch, caller: ConsoleCaller): Promise<IssueRow> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new IssueInputError("That issue was not found.");
  if (patch.status !== undefined && !(patch.status in STATUS_LABEL)) throw new IssueInputError("Unknown status.");
  if (patch.severity !== undefined && !(patch.severity in SEVERITY_LABEL)) throw new IssueInputError("Unknown severity.");
  const note = typeof patch.note === "string" ? patch.note.trim() : "";
  if (note.length > 500) throw new IssueInputError("Keep a note under 500 characters.");
  if (patch.assignee !== undefined && patch.assignee !== null) {
    const developers = await listDevelopers();
    const dev = developers.find((d) => d.uid === patch.assignee);
    if (!dev) throw new IssueInputError("Issues can be assigned to developer accounts only.");
  }

  const ref = adminDb().collection(ISSUES).doc(id);
  const by = caller.email ?? caller.uid;
  const developers = await listDevelopers();
  const who = (uid: string | null) => (uid ? (developers.find((d) => d.uid === uid)?.email ?? uid) : "nobody");

  const { before, after } = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new IssueInputError("That issue was not found.");
    const before = asIssue(id, snap.data()!);
    const now = Date.now();
    const changes: string[] = [];
    const after: IssueRow = { ...before };
    if (patch.status && patch.status !== before.status) {
      after.status = patch.status;
      after.resolvedAt = patch.status === "resolved" || patch.status === "wont_fix" ? now : null;
      changes.push(`Status: ${STATUS_LABEL[before.status]} → ${STATUS_LABEL[patch.status]}`);
    }
    if (patch.assignee !== undefined && patch.assignee !== before.assignee) {
      after.assignee = patch.assignee;
      changes.push(patch.assignee ? `Assigned to ${who(patch.assignee)}` : "Unassigned");
    }
    if (patch.severity && patch.severity !== before.severity) {
      after.severity = patch.severity;
      changes.push(`Severity: ${SEVERITY_LABEL[before.severity]} → ${SEVERITY_LABEL[patch.severity]}`);
    }
    if (note) changes.push(`Note: ${note}`);
    if (!changes.length) return { before, after: before };
    after.updatedAt = now;
    after.history = [...before.history, ...changes.map((change) => ({ at: now, by, change }))].slice(-HISTORY_LIMIT);
    const { id: _id, ...stored } = after;
    void _id;
    tx.set(ref, stored);
    return { before, after };
  });

  if (after === before) return after;

  // Resolving a site-error issue resolves its error group too (and reopening reopens it).
  if (after.source === "error" && before.status !== after.status) {
    const done = after.status === "resolved" || after.status === "wont_fix";
    const wasDone = before.status === "resolved" || before.status === "wont_fix";
    if (done !== wasDone) await setErrorGroupResolved(after.sourceRef, done, caller);
  }
  const last = after.history.slice(-4).filter((h) => h.by === by).map((h) => h.change);
  await recordConsoleEvent(caller, "issues.update", `Issue "${after.title.slice(0, 80)}": ${last.join("; ")}`, { issue: id, source: after.source });
  return after;
}

export async function createManualIssue(input: { title?: unknown; severity?: unknown; note?: unknown }, caller: ConsoleCaller): Promise<IssueRow> {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length < 3 || title.length > 160) throw new IssueInputError("Give the issue a title of 3 to 160 characters.");
  const severity = (typeof input.severity === "string" && input.severity in SEVERITY_LABEL ? input.severity : "medium") as IssueSeverity;
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 500) throw new IssueInputError("Keep a note under 500 characters.");
  const ref = adminDb().collection(ISSUES).doc();
  const now = Date.now();
  const by = caller.email ?? caller.uid;
  const issue: Issue = {
    source: "manual",
    sourceRef: ref.id,
    title,
    severity,
    status: "open",
    assignee: null,
    href: null,
    createdAt: now,
    updatedAt: now,
    lastSeenAt: now,
    resolvedAt: null,
    occurrences: 1,
    history: [{ at: now, by, change: "Opened" }, ...(note ? [{ at: now, by, change: `Note: ${note}` }] : [])],
  };
  await ref.set(issue);
  await recordConsoleEvent(caller, "issues.create", `Opened an issue: ${title}`, { issue: ref.id, severity });
  return { id: ref.id, ...issue };
}
