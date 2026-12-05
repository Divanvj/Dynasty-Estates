/**
 * Resolution Center rules (console design 2026-12-04, part 3). Pure, so the
 * server (src/lib/server/console-issues.ts) and the console page share them,
 * and tested in CI (tests/console-part3.test.mjs).
 *
 * An issue is raised automatically once per source item (deduplicated on
 * source + sourceRef): a new error group, a failed nightly step, an integrity
 * finding, a support request waiting for a reply. Developers can also open
 * one by hand.
 */

export type IssueSource = "error" | "job" | "integrity" | "support" | "manual";
export type IssueStatus = "open" | "investigating" | "resolved" | "wont_fix";
export type IssueSeverity = "low" | "medium" | "high";
export type IssueChange = { at: number; by: string; change: string };

export type Issue = {
  source: IssueSource;
  sourceRef: string;
  title: string;
  severity: IssueSeverity;
  status: IssueStatus;
  /** A developer's uid, or null. */
  assignee: string | null;
  /** Where to look in the console or /admin. */
  href: string | null;
  createdAt: number;
  updatedAt: number;
  lastSeenAt: number;
  resolvedAt: number | null;
  /** How many times the source reported it while the issue was open. */
  occurrences: number;
  history: IssueChange[];
};

export type Incoming = {
  source: Exclude<IssueSource, "manual">;
  sourceRef: string;
  title: string;
  severity: IssueSeverity;
  href: string | null;
  /** When the source last saw it (ms). */
  seenAt: number;
};

export const STATUS_LABEL: Record<IssueStatus, string> = {
  open: "Open",
  investigating: "Investigating",
  resolved: "Resolved",
  wont_fix: "Won't fix",
};

export const SOURCE_LABEL: Record<IssueSource, string> = {
  error: "Site error",
  job: "Nightly job",
  integrity: "Data integrity",
  support: "Support request",
  manual: "Opened by hand",
};

export const SEVERITY_LABEL: Record<IssueSeverity, string> = { low: "Low", medium: "Medium", high: "High" };
export const SEVERITY_RANK: Record<IssueSeverity, number> = { low: 0, medium: 1, high: 2 };
export const ACTIVE: IssueStatus[] = ["open", "investigating"];
export const HISTORY_LIMIT = 50;

/**
 * Sources whose issues reopen when the same thing is seen after it was
 * resolved: it was not fixed after all. (To accept a known problem, choose
 * "Won't fix".) A support request is a person's message: once someone closed
 * its issue, it stays closed.
 */
const REOPENS: IssueSource[] = ["error", "job", "integrity"];

/** FNV-1a, 64-bit: a short, stable id from any text (not a security hash). */
// BigInt() calls rather than 123n literals: the project's TypeScript target is below ES2020.
const FNV_OFFSET = BigInt("0xcbf29ce484222325");
const FNV_PRIME = BigInt("0x100000001b3");
const MASK_64 = BigInt("0xffffffffffffffff");

function fnv1a64(text: string): string {
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, "0");
}

/** The document id for an automatic issue: the same source item always lands on the same issue. */
export function issueDocId(source: IssueSource, sourceRef: string): string {
  return `${source}_${fnv1a64(sourceRef)}`;
}

function withHistory(history: IssueChange[], entry: IssueChange): IssueChange[] {
  return [...history, entry].slice(-HISTORY_LIMIT);
}

/**
 * What an automatic report does to its issue: create it, reopen it (an error
 * or job failure that happened again after it was resolved), touch it (still
 * open: note when it was last seen, raise the severity if needed) or nothing.
 * "Won't fix" is a person's decision and never reopens.
 */
export function mergeIncoming(
  existing: Issue | null,
  incoming: Incoming,
  now: number,
): { action: "create" | "reopen" | "touch" | "skip"; issue: Issue } {
  if (!existing) {
    return {
      action: "create",
      issue: {
        source: incoming.source,
        sourceRef: incoming.sourceRef,
        title: incoming.title,
        severity: incoming.severity,
        status: "open",
        assignee: null,
        href: incoming.href,
        createdAt: now,
        updatedAt: now,
        lastSeenAt: incoming.seenAt,
        resolvedAt: null,
        occurrences: 1,
        history: [{ at: now, by: "system", change: "Raised automatically" }],
      },
    };
  }

  if (existing.status === "wont_fix") return { action: "skip", issue: existing };

  if (existing.status === "resolved") {
    const resolvedAt = existing.resolvedAt ?? existing.updatedAt;
    if (REOPENS.includes(existing.source) && incoming.seenAt > resolvedAt) {
      return {
        action: "reopen",
        issue: {
          ...existing,
          title: incoming.title,
          status: "open",
          resolvedAt: null,
          updatedAt: now,
          lastSeenAt: incoming.seenAt,
          occurrences: existing.occurrences + 1,
          history: withHistory(existing.history, { at: now, by: "system", change: "Happened again" }),
        },
      };
    }
    return { action: "skip", issue: existing };
  }

  const severity = SEVERITY_RANK[incoming.severity] > SEVERITY_RANK[existing.severity] ? incoming.severity : existing.severity;
  if (incoming.seenAt <= existing.lastSeenAt && severity === existing.severity) return { action: "skip", issue: existing };
  return {
    action: "touch",
    issue: {
      ...existing,
      title: incoming.title,
      severity,
      lastSeenAt: Math.max(existing.lastSeenAt, incoming.seenAt),
      occurrences: existing.occurrences + (incoming.seenAt > existing.lastSeenAt ? 1 : 0),
    },
  };
}

/** Why a build cannot be rolled back to, or null when it can. */
export function rollbackRefusal(build: { id: string; state: string } | null, liveBuildId: string | null): string | null {
  if (!build) return "That build was not found.";
  if (build.state !== "READY") return "That build did not finish, so it cannot go live.";
  if (build.id === liveBuildId) return "That build is already live.";
  return null;
}
