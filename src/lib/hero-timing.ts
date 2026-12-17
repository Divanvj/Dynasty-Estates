/**
 * The home hero slideshow's timing (owner, 17 Dec 2026), in one place.
 *
 * HomeHeroSlideshow runs its clock on these numbers and hands the CSS its
 * durations through custom properties (`heroTimingStyle`), so the dissolve and
 * the zoom in globals.css (`.hero-slide*`) can never drift from the clock.
 */

/** How long each picture is shown before the next one dissolves in. */
export const HERO_DWELL_MS = 8_000;
/** The dissolve between two pictures. */
export const HERO_FADE_MS = 3_200;
/** The slow zoom runs from the start of a picture's fade-in to the end of its fade-out. */
export const HERO_ZOOM_MS = HERO_DWELL_MS + 2 * HERO_FADE_MS;

export function heroTimingStyle(): Record<"--hero-fade-ms" | "--hero-zoom-ms", string> {
  return {
    "--hero-fade-ms": `${HERO_FADE_MS}ms`,
    "--hero-zoom-ms": `${HERO_ZOOM_MS}ms`,
  };
}
