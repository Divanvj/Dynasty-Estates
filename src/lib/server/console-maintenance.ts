// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { rollbackRefusal } from "@/lib/issues";

import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import type { NightlyStep } from "./console-issues";
import { adminApp, adminConfigError, googleApi } from "./firebase-admin";
import { APP_HOSTING_BACKEND, lastNightlyRun } from "./platform-checks";

/*
  Maintenance (console design, part 3): App Hosting builds with a roll-back
  to an earlier one, and the nightly job's last result per step. Site
  switches and tools keep their own routes (/api/console/config, /tools/*).

  Rolling back starts a new App Hosting rollout of an earlier, finished build.
  It needs the Firebase App Hosting Admin role on the backend's service
  account; with only Viewer the API answers 403 and the console says so.
  The next push to main deploys as usual and replaces the rolled-back build.
*/

const API = "https://firebaseapphosting.googleapis.com/v1beta";

type ApiBuild = { name: string; state?: string; createTime: string; source?: { codebase?: { hash?: string; commitMessage?: string; author?: { displayName?: string } } } };
type ApiRollout = { name: string; state: string; createTime: string; build: string };

export type BuildRow = { id: string; state: string; createdAt: string; sha: string | null; message: string | null; live: boolean };

async function readBuilds() {
  const [builds, rollouts] = await Promise.all([
    googleApi<{ builds?: ApiBuild[] }>(`${API}/${APP_HOSTING_BACKEND}/builds?pageSize=50`),
    googleApi<{ rollouts?: ApiRollout[] }>(`${API}/${APP_HOSTING_BACKEND}/rollouts?pageSize=50`),
  ]);
  const sortedRollouts = (rollouts.data?.rollouts ?? []).sort((a, b) => b.createTime.localeCompare(a.createTime));
  const live = sortedRollouts.find((r) => r.state === "SUCCEEDED");
  const liveBuildId = live?.build?.split("/").pop() ?? null;
  const pending = sortedRollouts.find((r) => ["QUEUED", "PENDING_BUILD", "PROGRESSING"].includes(r.state)) ?? null;
  const rows: BuildRow[] = (builds.data?.builds ?? [])
    .sort((a, b) => b.createTime.localeCompare(a.createTime))
    .slice(0, 15)
    .map((b) => {
      const id = b.name.split("/").pop() ?? b.name;
      return {
        id,
        state: b.state ?? "UNKNOWN",
        createdAt: b.createTime,
        sha: b.source?.codebase?.hash ?? null,
        message: b.source?.codebase?.commitMessage?.split("\n")[0] ?? null,
        live: id === liveBuildId,
      };
    });
  return {
    connected: builds.ok,
    error: builds.ok ? null : (builds.error ?? `App Hosting API ${builds.status}`),
    builds: rows,
    liveBuildId,
    pending: pending ? { id: pending.name.split("/").pop() ?? pending.name, state: pending.state, build: pending.build.split("/").pop() ?? null } : null,
  };
}

export async function getMaintenance() {
  if (!adminApp()) {
    return { appHosting: { connected: false, error: adminConfigError() ?? "No admin credentials.", builds: [], liveBuildId: null, pending: null }, nightly: null, cronSet: false };
  }
  const [appHosting, nightly] = await Promise.all([readBuilds(), lastNightlyRun()]);
  return {
    appHosting,
    nightly: nightly === "unknown" ? null : (nightly as (Exclude<typeof nightly, "unknown"> & { steps?: NightlyStep[]; byHand?: string | null }) | null),
    cronSet: (process.env.CRON_SECRET ?? "").length >= 16,
  };
}

export class MaintenanceError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 409 | 502,
  ) {
    super(message);
  }
}

/** Starts a rollout of an earlier build. Returns the new rollout's id. */
export async function rollbackTo(buildId: string, caller: ConsoleCaller): Promise<{ rolloutId: string; build: BuildRow }> {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(buildId)) throw new MaintenanceError("That build was not found.", 400);
  const { builds, liveBuildId, pending } = await readBuilds();
  const build = builds.find((b) => b.id === buildId) ?? null;
  const refusal = rollbackRefusal(build, liveBuildId);
  if (refusal) throw new MaintenanceError(refusal, 409);
  if (pending) throw new MaintenanceError("Another deploy is still in progress. Wait for it to finish, then try again.", 409);

  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const rolloutId = `console-rollback-${stamp}`;
  const response = await googleApi<{ name?: string }>(`${API}/${APP_HOSTING_BACKEND}/rollouts?rolloutId=${rolloutId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ build: `${APP_HOSTING_BACKEND}/builds/${buildId}` }),
  });
  if (!response.ok) {
    if (response.status === 403) {
      throw new MaintenanceError(
        "The server's account may read App Hosting but not change it. Rolling back needs the Firebase App Hosting Admin role on firebase-app-hosting-compute@dynasty-estates.iam.gserviceaccount.com (Google Cloud → IAM).",
        403,
      );
    }
    throw new MaintenanceError(`App Hosting did not start the roll-back: ${response.error ?? `HTTP ${response.status}`}`, 502);
  }
  await recordConsoleEvent(caller, "deploys.rollback", `Rolled the live site back to ${build!.sha ? build!.sha.slice(0, 7) : buildId}${build!.message ? ` (${build!.message})` : ""}`, {
    buildId,
    rolloutId,
    from: liveBuildId,
  });
  return { rolloutId, build: build! };
}
