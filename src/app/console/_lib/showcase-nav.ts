/**
 * The developer console's Showcase entry (spec
 * docs/superpowers/specs/2026-12-17-showcase-design.md, 7.3). In the private
 * showcase it opens the Showcase switch page; on live, where that page does not
 * exist, it links out to the showcase's own console. Pure and import-free, so
 * tests/showcase-console.test.mjs runs it with plain node; the shell passes
 * SHOWCASE_ORIGIN from lib/site-mode.ts.
 */
export function showcaseNavItem(
  mode: "live" | "showcase",
  showcaseOrigin: string,
): { href: string; label: string; external: boolean } {
  return mode === "showcase"
    ? { href: "/console/showcase", label: "Showcase", external: false }
    : { href: `${showcaseOrigin}/console/showcase`, label: "Open showcase", external: true };
}
