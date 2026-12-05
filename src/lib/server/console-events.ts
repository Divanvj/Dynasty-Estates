// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { getEventLog, type LogEvent } from "./console-data";
import { appHostingRollouts, mainCommits } from "./platform-checks";

/*
  The event log's one timeline (console design, part 2): today's sources from
  getEventLog, plus App Hosting rollouts and commits on main, with console
  actions sorted into "deploys & maintenance" and "security". A source that
  cannot be read is named in `unavailable`, never silently left out.
*/

/** Console actions that change who can do what: shown under Security. */
const SECURITY = /^(users\.|test-role|security\.|twostep\.)/;
/** Console actions that keep the site running: shown under Deploys & maintenance. */
const MAINTENANCE = /^(nightly\.|health\.|config\.|tools\.|integrity\.|email\.)/;

export async function getTimeline(sinceMs: number) {
  const [base, rollouts, commits] = await Promise.all([getEventLog(sinceMs), appHostingRollouts(30), mainCommits(40)]);
  const unavailable: string[] = [];
  const events: LogEvent[] = base.map((e) => {
    if (e.category !== "console") return e;
    if (SECURITY.test(e.detail)) return { ...e, category: "security" };
    if (MAINTENANCE.test(e.detail)) return { ...e, category: "deploys" };
    return e;
  });

  if (!rollouts.connected) unavailable.push(`App Hosting rollouts (${rollouts.error ?? "not readable"})`);
  for (const r of rollouts.rollouts) {
    if (Date.parse(r.createdAt) < sinceMs) continue;
    const failed = r.state === "FAILED";
    events.push({
      id: `roll-${r.id}`,
      category: "deploys",
      at: new Date(r.createdAt).toISOString(),
      title: failed ? "Deploy failed" : r.state === "SUCCEEDED" ? "Deployed to the live site" : `Deploy ${r.state.toLowerCase()}`,
      detail: `${r.sha ? r.sha.slice(0, 7) : r.buildId ?? r.id}${r.message ? ` · ${r.message.split("\n")[0]}` : ""}`,
      actor: "App Hosting",
      severity: failed ? "error" : "info",
      href: "/console/deploys",
    });
  }

  if (commits === null) unavailable.push("GitHub commits (GitHub did not answer)");
  for (const c of commits ?? []) {
    if (Date.parse(c.at) < sinceMs) continue;
    events.push({
      id: `git-${c.sha}`,
      category: "code",
      at: new Date(c.at).toISOString(),
      title: "Commit on main",
      detail: `${c.sha.slice(0, 7)} · ${c.message}`,
      actor: c.author,
      severity: "info",
    });
  }

  return { events: events.sort((a, b) => b.at.localeCompare(a.at)), unavailable };
}
