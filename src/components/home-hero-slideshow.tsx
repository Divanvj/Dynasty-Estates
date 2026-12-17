"use client";

import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { PauseIcon, PlayIcon } from "@/components/icons";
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
 * Reduced motion: no zoom or parallax; the pictures still change, with
 * a plain fade. The Pause button stops the clock and the zoom (WCAG 2.2.2).
 */
export default function HomeHeroSlideshow({ slides, children }: { slides: HeroSlide[]; children?: ReactNode }) {
  const [active, setActive] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [warm, setWarm] = useState(false);
  // The current picture's time is up; waiting for the next to be ready.
  const [due, setDue] = useState(false);
  const visible = usePageVisible();
  const count = slides.length;
  const running = count > 1 && !paused && visible;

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

      {count > 1 ? (
        // Bottom right on wide screens, clear of the search; top right on
        // phones, where the search fills the width at the bottom.
        <div className="absolute right-3 top-3 z-20 flex items-center gap-2 rounded-full border border-white/20 bg-black/30 py-1.5 pl-3 pr-1.5 text-white shadow-lg backdrop-blur-md sm:right-5 sm:top-5 lg:bottom-36 lg:right-10 lg:top-auto">
          <div className="flex items-center gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`Picture ${i + 1} of ${count}`}
                aria-current={i === active ? "true" : undefined}
                className={`relative tap-44 h-1.5 cursor-pointer rounded-full transition-all duration-500 ${
                  i === active ? "w-5 bg-white/35" : "w-1.5 bg-white/45 hover:bg-white/80"
                }`}
              >
                {/* The active dot fills over the picture's time on screen; it
                    restarts with each picture (the key) and holds on pause. */}
                {i === active ? (
                  <span
                    key={active}
                    aria-hidden="true"
                    className="hero-progress absolute inset-0 rounded-full bg-white"
                    style={{ "--hero-dwell-ms": `${HERO_DWELL_MS}ms` } as CSSProperties}
                    data-paused={running ? undefined : "true"}
                  />
                ) : null}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Play the pictures" : "Pause the pictures"}
            title={paused ? "Play" : "Pause"}
            className="relative tap-44 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
          >
            {paused ? <PlayIcon className="h-3.5 w-3.5" /> : <PauseIcon className="h-3.5 w-3.5" />}
          </button>
        </div>
      ) : null}
    </>
  );
}
