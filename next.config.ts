import { execSync } from "node:child_process";
import type { NextConfig } from "next";

import { buildCommitSha, buildEnvName } from "./src/lib/hosting-env";
import { securityHeaders } from "./src/lib/security-headers";
import { assertSiteMode, siteModeOf } from "./src/lib/site-mode";

// Showcase Mode must never run against live data, and the showcase project
// never as an open live site: stops `next build` and `next start` (spec
// 2026-12-17-showcase-design.md, 7.1).
assertSiteMode(process.env);

/**
 * Which commit this build is, for the developer console's Deploys page. Vercel
 * sets VERCEL_GIT_COMMIT_SHA; any other host may pass BUILD_COMMIT_SHA; a build
 * from a checkout asks git. "unknown" is reported as such, never guessed.
 */
function buildSha(): string {
  const fromHost = buildCommitSha(process.env);
  if (fromHost) return fromHost;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

/**
 * The one Firebase Storage bucket the image optimiser may fetch from: this
 * project's own. With a bare hostname, `/_next/image` would resize files from
 * any Firebase project or public Google Cloud bucket (audit finding S5), feeding
 * outside files to the optimiser and billing this project for the work. The
 * bucket comes from the variable the browser SDK already uses, so a staging
 * project gets its own bucket without a code change.
 */
const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "dynasty-estates.firebasestorage.app";

const nextConfig: NextConfig = {
  // No `X-Powered-By: Next.js` header: it only tells a visitor which framework,
  // and so which published advisories, to try (audit finding S11).
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_BUILD_SHA: buildSha(),
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
    NEXT_PUBLIC_BUILD_ENV: buildEnvName(process.env),
  },
  // Dev-only: the shared demo is exposed through a cloudflared quick tunnel, so
  // dev asset + HMR requests arrive from a *.trycloudflare.com origin. Without
  // this the client bundle never hydrates over the tunnel and role-gated pages
  // render as an empty skeleton.
  //
  // The private 192.168.x.x range is here for the same reason: `next dev` binds
  // 0.0.0.0, so a phone on the same Wi-Fi can reach this machine directly, and
  // without the origin allowed it hits the identical symptom — every page
  // returns 200 and then sits there unhydrated, which reads as a broken app
  // rather than a blocked origin. Private range only; this never matches a
  // public address, and `allowedDevOrigins` has no effect on a production build.
  allowedDevOrigins: ["*.trycloudflare.com", "192.168.*.*"],
  // The shared demo link is served by `next dev`, so the on-screen dev badge
  // would show to everyone testing it — and it sits over the mobile nav's first
  // tab. Compile and runtime errors are still surfaced.
  devIndicators: false,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      // Listing photos and floor plans: download URLs from getDownloadURL, which
      // all have the shape /v0/b/<bucket>/o/<encoded path>. storage.googleapis.com
      // is not allowed: no saved photo uses it, and it would admit any public bucket.
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
        pathname: `/v0/b/${storageBucket}/o/**`,
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          production: process.env.NODE_ENV === "production",
          emulators: process.env.NEXT_PUBLIC_USE_EMULATORS === "1",
          showcase: siteModeOf(process.env) === "showcase",
          authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "dynasty-estates.firebaseapp.com",
        }),
      },
    ];
  },
};

export default nextConfig;
