// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import type { HealthItem, HealthState } from "@/lib/health-strip";

import { adminApp, adminConfigError, googleApi, PROJECT_ID } from "./firebase-admin";
import { appHostingRollouts, getFirebaseStatus, lastNightlyRun, type Rollout } from "./platform-checks";

/*
  The console's "is the site healthy?" summary (design 2026-12-04): the
  dashboard's health strip and panels, and the bell on every console page.
  Every block reads a real source; a source that cannot be read reports its
  error and its item is "unknown", never "ok". Cached for a minute, because the
  bell asks on every page.
*/

/** The Cloud Monitoring uptime check on https://dynastyestates.co.za/ (created 4 Dec 2026). */
export const UPTIME_CHECK_ID = "dynastyestates-home-yHzg224wplM";

const PROJECT = `projects/${PROJECT_ID}`;
const DAY_MS = 24 * 60 * 60 * 1000;

type Point = { interval: { startTime: string; endTime: string }; value: { boolValue?: boolean; int64Value?: string; doubleValue?: number } };
type TimeSeries = { points?: Point[] };

function seriesUrl(filter: string, startMs: number, aligner?: string, period?: string) {
  const q = new URLSearchParams({
    filter,
    "interval.startTime": new Date(startMs).toISOString(),
    "interval.endTime": new Date().toISOString(),
  });
  if (aligner && period) {
    q.set("aggregation.alignmentPeriod", period);
    q.set("aggregation.perSeriesAligner", aligner);
  }
  return `https://monitoring.googleapis.com/v3/${PROJECT}/timeSeries?${q}`;
}

export type Uptime = { ratio: number | null; since: string | null; lastCheckOk: boolean | null; error?: string };

async function uptime(): Promise<Uptime> {
  const r = await googleApi<{ timeSeries?: TimeSeries[] }>(
    seriesUrl(`metric.type="monitoring.googleapis.com/uptime_check/check_passed" AND metric.label.check_id="${UPTIME_CHECK_ID}"`, Date.now() - 7 * DAY_MS),
  );
  if (!r.ok) return { ratio: null, since: null, lastCheckOk: null, error: r.error ?? `Monitoring API ${r.status}` };
  const points = (r.data?.timeSeries ?? []).flatMap((s) => s.points ?? []);
  if (!points.length) return { ratio: null, since: null, lastCheckOk: null };
  const passed = points.filter((p) => p.value.boolValue === true).length;
  const times = points.map((p) => Date.parse(p.interval.endTime)).filter(Number.isFinite);
  const latest = Math.max(...times);
  // The latest round of checks (one per region): up if most regions passed.
  const lastRound = points.filter((p) => latest - Date.parse(p.interval.endTime) < 6 * 60 * 1000);
  return {
    ratio: passed / points.length,
    since: new Date(Math.min(...times)).toISOString(),
    lastCheckOk: lastRound.filter((p) => p.value.boolValue).length * 2 > lastRound.length,
  };
}

export type Backups = { pitr: boolean | null; lastBackupAt: string | null; error?: string };

async function backups(): Promise<Backups> {
  const [db, list] = await Promise.all([
    googleApi<{ pointInTimeRecoveryEnablement?: string; locationId?: string }>(`https://firestore.googleapis.com/v1/${PROJECT}/databases/(default)`),
    googleApi<{ backups?: Array<{ snapshotTime?: string; state?: string; database?: string }> }>(`https://firestore.googleapis.com/v1/${PROJECT}/locations/-/backups`),
  ]);
  if (!db.ok) return { pitr: null, lastBackupAt: null, error: db.error ?? `Firestore Admin API ${db.status}` };
  const ready = (list.data?.backups ?? []).filter((b) => b.state === "READY" && b.snapshotTime && (b.database ?? "").endsWith("/databases/(default)"));
  const last = ready.map((b) => b.snapshotTime!).sort().pop() ?? null;
  return { pitr: db.data?.pointInTimeRecoveryEnablement === "POINT_IN_TIME_RECOVERY_ENABLED", lastBackupAt: last, error: list.ok ? undefined : (list.error ?? undefined) };
}

export type FirestoreUsage = { readsToday: number | null; writesToday: number | null; error?: string };

async function firestoreUsage(): Promise<FirestoreUsage> {
  const sum = async (metric: string) => {
    const r = await googleApi<{ timeSeries?: TimeSeries[] }>(seriesUrl(`metric.type="firestore.googleapis.com/document/${metric}"`, Date.now() - DAY_MS, "ALIGN_SUM", "86400s"));
    if (!r.ok) throw new Error(r.error ?? `Monitoring API ${r.status}`);
    return (r.data?.timeSeries ?? []).reduce((acc, s) => acc + (s.points ?? []).reduce((a, p) => a + Number(p.value.int64Value ?? 0), 0), 0);
  };
  try {
    const [readsToday, writesToday] = await Promise.all([sum("read_count"), sum("write_count")]);
    return { readsToday, writesToday };
  } catch (error) {
    return { readsToday: null, writesToday: null, error: error instanceof Error ? error.message : String(error) };
  }
}

export type HealthSummary = {
  checkedAt: string;
  items: HealthItem[];
  uptime: Uptime;
  rollouts: Rollout[];
  backups: Backups;
  firestore: FirestoreUsage;
};

const ago = (iso: string) => {
  const h = Math.round((Date.now() - Date.parse(iso)) / 3_600_000);
  return h < 1 ? "under an hour ago" : h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};

async function compute(): Promise<HealthSummary> {
  if (!adminApp()) {
    const error = adminConfigError() ?? "No admin credentials.";
    const unknown = (id: string, label: string): HealthItem => ({ id, label, state: "unknown", detail: "server not connected" });
    return {
      checkedAt: new Date().toISOString(),
      items: [unknown("site", "Site"), unknown("rollout", "Deploys"), unknown("nightly", "Nightly job"), unknown("rules", "Security rules"), unknown("backups", "Backups")],
      uptime: { ratio: null, since: null, lastCheckOk: null, error },
      rollouts: [],
      backups: { pitr: null, lastBackupAt: null, error },
      firestore: { readsToday: null, writesToday: null, error },
    };
  }

  const [up, rollouts, nightly, firebase, bk, usage] = await Promise.all([
    uptime(),
    appHostingRollouts(5),
    lastNightlyRun(),
    getFirebaseStatus(),
    backups(),
    firestoreUsage(),
  ]);

  const items: HealthItem[] = [];

  items.push(
    up.lastCheckOk === null
      ? { id: "site", label: "Site", state: "unknown", detail: up.error ? "uptime check not readable" : "no checks yet", href: "/console/performance" }
      : up.lastCheckOk
        ? { id: "site", label: "Site", state: "ok", detail: "up", href: "/console/performance" }
        : { id: "site", label: "Site", state: "error", detail: "down in the latest check", href: "/console/performance" },
  );

  const latest = rollouts.rollouts[0];
  items.push(
    !rollouts.connected || !latest
      ? { id: "rollout", label: "Deploys", state: "unknown", detail: "App Hosting not readable", href: "/console/deploys" }
      : latest.state === "FAILED"
        ? { id: "rollout", label: "Deploys", state: "error", detail: `latest rollout failed (${latest.sha?.slice(0, 7) ?? latest.buildId})`, href: "/console/deploys" }
        : latest.state === "SUCCEEDED"
          ? { id: "rollout", label: "Deploys", state: "ok", detail: `live ${latest.sha?.slice(0, 7) ?? ""}`.trim(), href: "/console/deploys" }
          : { id: "rollout", label: "Deploys", state: "warning", detail: `rollout ${latest.state.toLowerCase()}`, href: "/console/deploys" },
  );

  let nightlyState: HealthState = "unknown";
  let nightlyDetail = "not readable";
  if (nightly && nightly !== "unknown") {
    const fresh = Date.now() - Date.parse(nightly.lastRunAt) <= 26 * 3_600_000;
    nightlyState = !fresh ? "error" : nightly.ok ? "ok" : "warning";
    nightlyDetail = !fresh ? `last ran ${ago(nightly.lastRunAt)}` : nightly.ok ? `ran ${ago(nightly.lastRunAt)}` : `ran with failures: ${nightly.failures.join(", ")}`;
  } else if (nightly === null) {
    nightlyState = "warning";
    nightlyDetail = "has not run yet";
  }
  items.push({ id: "nightly", label: "Nightly job", state: nightlyState, detail: nightlyDetail, href: "/console/events" });

  const rulesState = firebase.connected ? (firebase.rules.state as HealthState) : "unknown";
  items.push({
    id: "rules",
    label: "Security rules",
    state: rulesState === "ok" || rulesState === "warning" ? rulesState : "unknown",
    detail: rulesState === "ok" ? "live = main" : rulesState === "warning" ? "live differs from main" : "not readable",
    href: "/console/firebase",
  });

  let backupState: HealthState = "unknown";
  let backupDetail = "not readable";
  if (bk.pitr !== null) {
    const recent = bk.lastBackupAt && Date.now() - Date.parse(bk.lastBackupAt) <= 26 * 3_600_000;
    backupState = !bk.pitr ? "error" : recent ? "ok" : bk.lastBackupAt ? "warning" : "unknown";
    backupDetail = !bk.pitr ? "point-in-time recovery is off" : bk.lastBackupAt ? `last backup ${ago(bk.lastBackupAt)}` : "no backup yet";
  }
  items.push({ id: "backups", label: "Backups", state: backupState, detail: backupDetail, href: "/console/firebase" });

  return { checkedAt: new Date().toISOString(), items, uptime: up, rollouts: rollouts.rollouts, backups: bk, firestore: usage };
}

let cache: { at: number; value: Promise<HealthSummary> } | null = null;

/** The health summary, computed at most once a minute per server instance. */
export function getHealthSummary(): Promise<HealthSummary> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  const value = compute().catch((error) => {
    cache = null;
    throw error;
  });
  cache = { at: Date.now(), value };
  return value;
}
