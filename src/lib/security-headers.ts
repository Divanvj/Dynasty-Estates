/**
 * The response headers every page carries (next.config.ts headers()). Pure,
 * with no imports, so `tests/security-headers.test.mjs` runs it with plain node.
 */
export type HeaderEnv = {
  /** `next build` / `next start`, as opposed to `next dev`. */
  production: boolean;
  /** `npm run dev:emulators`: the browser talks to Firebase on 127.0.0.1. */
  emulators: boolean;
  /** The private showcase deployment (lib/site-mode.ts): never indexed. */
  showcase: boolean;
  /** Firebase Auth's domain (sign-in pop-up and its iframe). */
  authDomain: string;
};

export function securityHeaders(env: HeaderEnv): Array<{ key: string; value: string }> {
  return [
    { key: "X-DNS-Prefetch-Control", value: "on" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
    // Enforced (audit item 1.2, tracker 3.12). It ran report-only from 29 Nov.
    // Anything it blocks is reported to /console/errors as a
    // "ContentSecurityPolicy" error (components/telemetry-reporter.tsx), so a
    // missing source shows up rather than failing silently.
    { key: "Content-Security-Policy", value: contentSecurityPolicy(env) },
    // HTTPS only, for a year (tracker 3.12): App Hosting does not add it. Not
    // includeSubDomains or preload until every subdomain of dynastyestates.co.za
    // is known to serve HTTPS. Local development runs over plain http, where
    // browsers ignore it anyway.
    ...(env.production ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
    // Keeps other sites' windows from scripting this one, while still letting
    // Google's sign-in pop-up report back (Firebase's documented setting for
    // signInWithPopup).
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    // The showcase is private (spec 2026-12-17-showcase-design.md, 7.2):
    // every response tells search engines to stay out. Never on live.
    ...(env.showcase ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
  ];
}

/**
 * The Content-Security-Policy (audit findings S2 and S11).
 *
 * script-src keeps 'unsafe-inline' because Next.js writes its page bootstrap as
 * inline scripts; removing it needs per-request nonces, which would make every
 * page dynamic (no 5-minute catalogue cache). The other directives still cut
 * what an injected script could load, frame, connect to or submit to.
 * Sources come from what the site uses: Firebase Auth, Firestore and Storage;
 * Google sign-in and reCAPTCHA (phone sign-in); OpenStreetMap tiles; Unsplash
 * photos; Google Maps, YouTube, Vimeo and Matterport embeds. The Vercel hosts
 * went when the Vercel deployment was retired (4 Dec, tracker 3.12). On the
 * local emulators the browser also talks to Auth, Firestore and Storage on
 * 127.0.0.1.
 */
export function contentSecurityPolicy(env: HeaderEnv): string {
  const dev = !env.production;
  const emulators = env.emulators ? ["http://127.0.0.1:*"] : [];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), "https://apis.google.com", "https://www.google.com", "https://www.gstatic.com"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https://images.unsplash.com", "https://firebasestorage.googleapis.com", "https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org", "https://*.googleusercontent.com", "https://www.gstatic.com", "https://maps.gstatic.com", ...emulators],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", "https://*.googleapis.com", `https://${env.authDomain}`, "https://www.google.com", ...emulators, ...(dev ? ["ws:"] : [])],
    "frame-src": ["'self'", `https://${env.authDomain}`, "https://accounts.google.com", "https://www.google.com", "https://maps.google.com", "https://www.youtube-nocookie.com", "https://www.youtube.com", "https://player.vimeo.com", "https://my.matterport.com", ...emulators],
    "media-src": ["'self'", "blob:", "https://firebasestorage.googleapis.com", ...emulators],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}
