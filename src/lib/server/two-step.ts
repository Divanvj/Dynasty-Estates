// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { adminApp, adminAuth, adminDb } from "./firebase-admin";

/*
  The "require two-step sign-in" switch (console design, part 3; tracker
  1.4). Stored in platform_config/security, server-only, apart from the site
  switches so the flags page's save can never change it. While it is on, the
  console API and the admin API accept only sessions that signed in with an
  authenticator code (lib/two-step.ts).

  Turned on and off in /console/security. If every developer is locked out
  (a lost phone), `node scripts/two-step-off.mjs --key <service-account.json>`
  turns it off without signing in.
*/

export const SECURITY_DOC = "platform_config/security";
export type TwoStepSwitch = { requireTwoStep: boolean; updatedAt: string | null; updatedBy: string | null };

const OFF: TwoStepSwitch = { requireTwoStep: false, updatedAt: null, updatedBy: null };
let cache: { at: number; value: TwoStepSwitch } | null = null;

/** The switch, cached 30 seconds per server instance (it is read on every console and admin call). */
export async function readTwoStepSwitch(fresh = false): Promise<TwoStepSwitch> {
  if (!adminApp()) return OFF;
  if (!fresh && cache && Date.now() - cache.at < 30_000) return cache.value;
  const data = (await adminDb().doc(SECURITY_DOC).get()).data() ?? {};
  const value: TwoStepSwitch = {
    requireTwoStep: data.requireTwoStep === true,
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : null,
    updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : null,
  };
  cache = { at: Date.now(), value };
  return value;
}

export async function writeTwoStepSwitch(on: boolean, by: string): Promise<TwoStepSwitch> {
  const value: TwoStepSwitch = { requireTwoStep: on, updatedAt: new Date().toISOString(), updatedBy: by };
  await adminDb().doc(SECURITY_DOC).set(value);
  cache = { at: Date.now(), value };
  return value;
}

export type CoverageRow = { uid: string; email: string | null; group: "developer" | "admin" | "moderator"; twoStep: boolean };

/** Every account the switch affects (developers, admins, moderators), and whether it has two-step. */
export async function twoStepCoverage(): Promise<CoverageRow[]> {
  const rows: CoverageRow[] = [];
  let pageToken: string | undefined;
  do {
    const page = await adminAuth().listUsers(1000, pageToken);
    for (const u of page.users) {
      if (u.disabled) continue;
      const c = u.customClaims ?? {};
      const group = c.developer === true || c.role === "developer" ? "developer" : c.role === "admin" ? "admin" : c.role === "moderator" ? "moderator" : null;
      if (!group) continue;
      rows.push({ uid: u.uid, email: u.email ?? null, group, twoStep: (u.multiFactor?.enrolledFactors?.length ?? 0) > 0 });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return rows.sort((a, b) => Number(a.twoStep) - Number(b.twoStep) || a.group.localeCompare(b.group) || String(a.email).localeCompare(String(b.email)));
}
