/**
 * Which kind of deployment this is: the live portal, or the private showcase
 * used to demo Dynasty to estate agencies (design:
 * docs/superpowers/specs/2026-12-17-showcase-design.md).
 *
 * The showcase is the same code, built with NEXT_PUBLIC_SITE_MODE=showcase
 * against its own Firebase project (`dynasty-showcase`). Live leaves the
 * setting unset. Pure, with no imports, so tests/site-mode.test.mjs runs it
 * with plain node and next.config.ts can call the guard.
 */
export type SiteMode = "live" | "showcase";

type Env = Record<string, string | undefined>;

export const LIVE_PROJECT_ID = "dynasty-estates";
export const SHOWCASE_PROJECT_ID = "dynasty-showcase";
export const SHOWCASE_ORIGIN = "https://showcase.dynastyestates.co.za";

/** "showcase" only for that exact value (trimmed); anything else is live. */
export function siteModeOf(env: Env): SiteMode {
  return env.NEXT_PUBLIC_SITE_MODE?.trim() === "showcase" ? "showcase" : "live";
}

/**
 * This deployment's mode. Written as a literal `process.env.NEXT_PUBLIC_…`
 * read so Next.js inlines it into browser code as well.
 */
export function isShowcase(): boolean {
  return siteModeOf({ NEXT_PUBLIC_SITE_MODE: process.env.NEXT_PUBLIC_SITE_MODE }) === "showcase";
}

/**
 * Why this mode may not run against this project, or null. Showcase behaviour
 * (made-up activity, persona sign-ins) must never touch live data, and the
 * showcase project must never run as an open, indexable live site. The local
 * emulators (`demo-*` projects) may run either way.
 */
export function siteModeProblem(env: Env): string | null {
  const mode = siteModeOf(env);
  const project = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ?? "";
  if (mode === "showcase" && project === LIVE_PROJECT_ID) {
    return `NEXT_PUBLIC_SITE_MODE=showcase with the live Firebase project (${LIVE_PROJECT_ID}). The showcase runs only on ${SHOWCASE_PROJECT_ID}.`;
  }
  if (mode === "live" && project === SHOWCASE_PROJECT_ID) {
    return `The ${SHOWCASE_PROJECT_ID} project without NEXT_PUBLIC_SITE_MODE=showcase would run as an open live site. Set it in apphosting.showcase.yaml.`;
  }
  return null;
}

/** Stops `next build` and `next start` when siteModeProblem finds one. */
export function assertSiteMode(env: Env): void {
  const problem = siteModeProblem(env);
  if (problem) throw new Error(`[site-mode] ${problem}`);
}

/** Why mail is skipped in this mode, or null to carry on (lib/server/mail.ts). */
export function showcaseMailSkipReason(mode: SiteMode): string | null {
  return mode === "showcase" ? "Showcase: e-mail is never sent." : null;
}

/**
 * The Cache-Control for anything behind the showcase's wall. App Hosting puts a
 * CDN in front of the server, and its cache ignores the pass cookie: a page
 * cached for one pass holder could be handed to the next visitor without one.
 * So in the showcase nothing gated may be kept by a shared cache. Live keeps
 * the header it would have sent.
 */
export const SHOWCASE_NO_STORE = "private, no-store";

export function cacheControlFor(mode: SiteMode, liveValue: string): string {
  return mode === "showcase" ? SHOWCASE_NO_STORE : liveValue;
}
