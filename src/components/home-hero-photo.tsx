import { getImageProps } from "next/image";
import { preload } from "react-dom";

import HomeHeroSlideshow, { type HeroSlide } from "@/components/home-hero-slideshow";

/**
 * The pictures behind the home hero (owner, 15 Dec 2026): a slideshow of four
 * evening photographs of modern homes, each held for two minutes with a slow
 * zoom and dissolved into the next (HomeHeroSlideshow). They are mood pictures,
 * not listings, so they carry no caption and claim no place.
 *
 * This replaced the 25 Nov hero: one daylight render with a scroll-driven
 * camera move (HomeHeroScene, frames in public/hero/frames/). Those files are
 * no longer mounted; delete them once the owner has signed off the new hero.
 *
 * Art-directed: a wide crop from `md` up and a 3:4 crop on phones, so a phone
 * never downloads the desktop picture. Where the image optimiser runs (local
 * builds) both come at the screen's width. Where it is off, as on the live
 * App Hosting build, getImageProps gives no srcSet; each <source> then names
 * its file directly, since a <source> without one is skipped and every screen
 * would fall back to the <img>, the phone crop (15 Dec 2026, seen on live).
 * Sources: the owner's originals, resized to 2560px wide and 1080 x 1440
 * (public/hero/slides/), already WebP and sized for the screen they serve.
 *
 * The overlay (`.home-hero-cine` in globals.css) darkens the top under the
 * header and the bottom behind the search, and fades the last strip into the
 * page colour so the pictures meet the sections below without a hard edge.
 */
const SLIDES = [
  { name: "hero-1", wide: [2560, 1280], origin: "50% 62%" },
  { name: "hero-2", wide: [2560, 1463], origin: "42% 55%" },
  { name: "hero-3", wide: [2560, 1707], origin: "38% 50%" },
  { name: "hero-4", wide: [2560, 1110], origin: "58% 60%" },
] as const;

// `sizes` is the width the picture is actually drawn at: the full width, a
// little more on squarer screens, where object-cover widens the wider
// pictures to fill the hero's height, and the slow zoom adds up to 5%.
const WIDE_SIZES = "(min-aspect-ratio: 16/9) 100vw, 115vw";

export default function HomeHeroPhoto() {
  const slides: HeroSlide[] = SLIDES.map(({ name, wide: [width, height], origin }) => {
    const {
      props: { srcSet: wideSrcSet, src: wideSrc },
    } = getImageProps({ alt: "", sizes: WIDE_SIZES, src: `/hero/slides/${name}-wide.webp`, width, height });
    const {
      props: { srcSet: tallSrcSet, src: tallSrc, width: tallWidth, height: tallHeight },
    } = getImageProps({ alt: "", sizes: "100vw", src: `/hero/slides/${name}-tall.webp`, width: 1080, height: 1440 });
    return {
      wide: { srcSet: wideSrcSet ?? wideSrc, sizes: WIDE_SIZES, src: wideSrc },
      tall: {
        srcSet: tallSrcSet ?? tallSrc,
        src: tallSrc,
        width: typeof tallWidth === "number" ? tallWidth : undefined,
        height: typeof tallHeight === "number" ? tallHeight : undefined,
      },
      origin,
    };
  });

  // Only the first picture is preloaded from the <head>, one crop per screen
  // size (`media`), so the browser starts it before it has parsed down to the
  // <picture> and never fetches the crop it will not show. The others load
  // later, one at a time (see HomeHeroSlideshow).
  const [first] = slides;
  preload(first.wide.src, { as: "image", imageSrcSet: first.wide.srcSet, imageSizes: WIDE_SIZES, media: "(min-width: 768px)", fetchPriority: "high" });
  preload(first.tall.src, { as: "image", imageSrcSet: first.tall.srcSet, imageSizes: "100vw", media: "(max-width: 767px)", fetchPriority: "high" });

  return (
    <HomeHeroSlideshow slides={slides}>
      {/* Dark mode: the pictures are already evening light, so only a touch dimmer. */}
      <div className="absolute inset-0 dark:bg-[rgba(4,10,12,0.18)]" />
      <div className="home-hero-cine absolute inset-0" />
      {/* A faint film grain over photo and shades (owner, 17 Dec 2026). */}
      <div className="hero-grain absolute inset-0" />
    </HomeHeroSlideshow>
  );
}
