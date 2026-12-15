import Image from "next/image";
import type { ReactNode } from "react";

import BrandLogo from "@/components/brand-logo";

/**
 * The picture beside the sign-in and sign-up forms (owner, 15 Dec 2026): a
 * modern home at night under the Milky Way, with the brand on top. It replaced
 * a plain dark gradient with a headline. A mood picture, not a listing, so no
 * caption.
 *
 * Shown from `lg` only, as the panel was before: on a phone the form is the
 * whole screen. `loading="lazy"` is deliberate: a lazy image inside a hidden
 * panel is never fetched, so phones do not download it; from `lg` it is on
 * screen at once and loads straight away.
 *
 * `children` sit at the bottom of the picture (sign-up's list of what a free
 * account gives).
 *
 * The live build serves the file as it is (430 KB, no optimiser), so a first
 * visit showed a black panel for a moment. A 12 x 18 copy of the picture,
 * inlined below, is shown blurred until the photo arrives.
 */
const BLUR =
  "data:image/webp;base64,UklGRooAAABXRUJQVlA4IH4AAACQBACdASoMABIAPu1iqU2ppaOiMAgBMB2JbACdOUE4AAoLIKHAvKyTkx4fyAAA/vLaLLOdfm1cNe4X1HsbUHQRKFOMSShGaSuEfrRgmS5dIlSAPOWJJx3mVsRnZmI7QhktWo7UqDi4sBo/im1rimIFyvZb5YBzDNyrlobEAAA=";

export default function AuthPhotoPanel({ children }: { children?: ReactNode }) {
  return (
    <div className="relative hidden min-h-[640px] flex-col overflow-hidden bg-[#071113] text-white lg:flex">
      <Image
        src="/auth/sign-in.webp"
        alt=""
        fill
        loading="lazy"
        fetchPriority="high"
        sizes="600px"
        placeholder="blur"
        blurDataURL={BLUR}
        className="object-cover object-[center_64%]"
      />
      {/* Darker at the top behind the brand, and at the bottom behind any
          text placed there; the house in the middle stays clear. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(2,8,10,0.62)_0%,rgba(2,8,10,0)_26%,rgba(2,8,10,0)_58%,rgba(2,8,10,0.7)_100%)]"
      />
      <div className="relative flex flex-1 flex-col justify-between p-8">
        {/* The real mark, light-on-dark: the picture is dark in both themes. */}
        <BrandLogo onDark showOnMobile />
        {children}
      </div>
    </div>
  );
}
