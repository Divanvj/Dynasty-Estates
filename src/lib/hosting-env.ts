/**
 * What the hosting platform tells the app about itself. Pure, so it is tested
 * in CI (tests/hosting-env.test.mjs) and used by both next.config.ts and the
 * server's Firebase Admin set-up.
 *
 * The site is moving from Vercel to Firebase App Hosting
 * (docs/superpowers/plans/2026-12-04-phase-0-3-execution-plan.md). Until the
 * move is finished both must work, so nothing here assumes either.
 */

type Env = Record<string, string | undefined>;

const set = (value: string | undefined): value is string => typeof value === "string" && value.trim().length > 0;

/**
 * Where firebase-admin gets its credentials, in order:
 *   "inline"        FIREBASE_SERVICE_ACCOUNT, the key JSON (raw or base64) — Vercel
 *   "file"          FIREBASE_SERVICE_ACCOUNT_PATH, a key file — a developer's machine
 *   "google-cloud"  no key, running on Cloud Run (K_SERVICE is set) — Firebase App
 *                   Hosting, which signs in as the backend's own service account
 *   null            none: the server has no admin access and says so
 */
export function adminCredentialSource(env: Env): "inline" | "file" | "google-cloud" | null {
  if (set(env.FIREBASE_SERVICE_ACCOUNT)) return "inline";
  if (set(env.FIREBASE_SERVICE_ACCOUNT_PATH)) return "file";
  if (set(env.K_SERVICE)) return "google-cloud";
  return null;
}

/** The name a build reports for itself on /api/platform/build. */
export function buildEnvName(env: Env): string {
  if (set(env.VERCEL_ENV)) return env.VERCEL_ENV;
  if (set(env.FIREBASE_CONFIG)) return "app-hosting";
  return env.NODE_ENV === "production" ? "production-build" : "development";
}

/** The commit the host says it is building, or null to ask git (never a guess). */
export function buildCommitSha(env: Env): string | null {
  if (set(env.VERCEL_GIT_COMMIT_SHA)) return env.VERCEL_GIT_COMMIT_SHA.trim();
  if (set(env.BUILD_COMMIT_SHA)) return env.BUILD_COMMIT_SHA.trim();
  return null;
}
