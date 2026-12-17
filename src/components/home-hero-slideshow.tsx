"use client";

import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { HERO_DWELL_MS, HERO_FADE_MS, heroTimingStyle } from "@/lib/hero-timing";

/** One picture, art-directed: a wide crop from `md` up, a 3:4 crop on phones. */
export type HeroSlide = {
  /** `srcSet` is never empty: a <source> without one is skipped (see HomeHeroPhoto). */
  wide: { srcSet: string; sizes: string; src: string };
  tall: { srcSet: string; src: string; width: number | undefined; height: number | undefined };
  /** Where the slow zoom is anchored, so each picture drifts its own way. */
  origin: string;
};


function subscribeToVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True when the visitor's device asks for less motion. */
function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** False while the tab is in the background: the clock and the zoom stop. */
function usePageVisible() {
  return useSyncExternalStore(
    subscribeToVisibility,
    () => document.visibilityState === "visible",
    () => true,
  );
}

/**
 * The home hero's pictures (owner, 15 and 17 Dec 2026): four photographs, each
 * shown for eight seconds with a slow zoom, then dissolved into the next
 * (timing in lib/hero-timing.ts).
 *
 * Only the first picture loads with the page (preloaded from the head by
 * HomeHeroPhoto). The next one is mounted once the page has finished loading
 * and gone quiet; at any moment at most three pictures are mounted (the one
 * leaving, the one showing, the next). When its time is up, a picture waits
 * until the next one has decoded, so a slow connection never dissolves into
 * an empty frame.
 *
 * The incoming picture fades in ON TOP of the outgoing one, which stays fully
 * visible underneath until the dissolve is over: a true cross-dissolve, with no
 * dip to black half way.
 *
 * Depth (owner, 17 Dec 2026): the pictures scroll a little slower than the
 * page (`.hero-parallax`); the overlays passed in stay put. A drift that
 * followed the mouse was tried and dropped by the owner the same day: it
 * clashed with the zoom.
 *
 * No dots or Pause button (owner, 17 Dec 2026): the pictures are mood, not
 * content. Reduced motion is the way to stop them (WCAG 2.2.2): the first
 * picture is shown still, with no zoom, parallax or changes.
 */
export default function HomeHeroSlideshow({ slides, children }: { slides: HeroSlide[]; children?: ReactNode }) {
  const [active, setActive] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [warm, setWarm] = useState(false);
  // The current picture's time is up; waiting for the next to be ready.
  const [due, setDue] = useState(false);
  const visible = usePageVisible();
  const count = slides.length;
  const reducedMotion = usePrefersReducedMotion();
  const running = count > 1 && !reducedMotion && visible;

  // Time left on the current picture, kept across a pause or a hidden tab so
  // resuming does not restart the full two minutes.
  const remainingRef = useRef(HERO_DWELL_MS);
  const shownRef = useRef(0);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);

  const go = useCallback(
    (next: number) => {
      const target = ((next % count) + count) % count;
      if (target === active) return;
      setDue(false);
      setLeaving(active);
      setActive(target);
    },
    [active, count],
  );

  // Warm the next picture once the page has loaded and gone idle.
  useEffect(() => {
    if (count < 2) return;
    let idle = 0;
    let timer = 0;
    const start = () => {
      // Safari has no requestIdleCallback.
      if (typeof window.requestIdleCallback === "function") {
        idle = window.requestIdleCallback(() => setWarm(true), { timeout: 1500 });
      } else {
        timer = window.setTimeout(() => setWarm(true), 1000);
      }
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      if (idle) window.cancelIdleCallback(idle);
      if (timer) window.clearTimeout(timer);
    };
  }, [count]);

  const next = (active + 1) % count;

  // The clock. When it runs out the picture is `due`; the change itself waits
  // for the next picture (below).
  useEffect(() => {
    if (shownRef.current !== active) {
      shownRef.current = active;
      remainingRef.current = HERO_DWELL_MS;
    }
    if (!running || due) return;
    const startedAt = performance.now();
    const timer = window.setTimeout(() => {
      setWarm(true);
      setDue(true);
    }, remainingRef.current);
    return () => {
      window.clearTimeout(timer);
      remainingRef.current = Math.max(0, remainingRef.current - (performance.now() - startedAt));
    };
  }, [active, running, due]);

  // Change once the next picture has decoded. A picture that fails to decode
  // does not hold the show up: it is passed over by the dissolve like any other.
  useEffect(() => {
    if (!due || !running) return;
    const img = imgRefs.current[next];
    if (!img) return; // mounts with `warm`; this runs again then
    let cancelled = false;
    img
      .decode()
      .catch(() => undefined)
      .then(() => {
        if (!cancelled) go(next);
      });
    return () => {
      cancelled = true;
    };
  }, [due, running, next, warm, go]);

  // The outgoing picture is unmounted once the dissolve has finished.
  useEffect(() => {
    if (leaving === null) return;
    const timer = window.setTimeout(() => setLeaving(null), HERO_FADE_MS + 200);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  return (
    <>
      {/* The pictures and the overlays passed in: decoration only, so hidden
          from screen readers and never in the way of a click. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-[#05100f]">
        <div className="hero-parallax absolute inset-0">
        <div className="hero-slides absolute inset-0" style={heroTimingStyle() as CSSProperties} data-paused={running ? undefined : "true"}>
          {slides.map((slide, i) => {
            const state = i === active ? (leaving === null ? "active" : "entering") : i === leaving ? "leaving" : "idle";
            const mounted = i === active || i === leaving || (warm && i === next);
            if (!mounted) return null;
            const first = i === 0;
            return (
              <div key={i} className="hero-slide absolute inset-0 overflow-hidden" data-state={state}>
                <picture>
                  <source media="(min-width: 768px)" srcSet={slide.wide.srcSet} sizes={slide.wide.sizes} />
                  <source media="(max-width: 767px)" srcSet={slide.tall.srcSet} sizes="100vw" />
                  {/* A plain <img> inside <picture> is how next/image art direction works (getImageProps). */}
                  <img
                    ref={(el) => {
                      imgRefs.current[i] = el;
                    }}
                    src={slide.tall.src}
                    width={slide.tall.width}
                    height={slide.tall.height}
                    alt=""
                    decoding={first ? undefined : "async"}
                    loading={first ? "eager" : "lazy"}
                    fetchPriority={first ? "high" : "low"}
                    className="hero-slide__img h-full w-full object-cover object-center"
                    style={{ transformOrigin: slide.origin }}
                  />
                </picture>
              </div>
            );
          })}
        </div>
        </div>
        {children}
      </div>
    </>
  );
}
