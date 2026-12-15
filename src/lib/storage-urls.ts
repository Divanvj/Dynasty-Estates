/**
 * Firebase Storage download addresses:
 *   <origin>/v0/b/<bucket>/o/<encoded path>?alt=media&token=<token>
 * The origin is https://firebasestorage.googleapis.com live, and the Storage
 * emulator's address locally.
 *
 * Pure (no imports): tested by tests/listing-copy.test.mjs.
 */

export type DownloadUrlParts = { origin: string; bucket: string; path: string };

export function parseDownloadUrl(url: unknown): DownloadUrlParts | null {
  if (typeof url !== "string") return null;
  const match = /^(https?:\/\/[^/]+)\/v0\/b\/([^/]+)\/o\/([^?#]+)/.exec(url);
  if (!match) return null;
  try {
    return { origin: match[1], bucket: decodeURIComponent(match[2]), path: decodeURIComponent(match[3]) };
  } catch {
    return null;
  }
}

/** The stored file's path, or "" when the address isn't a Storage download address. */
export function storagePathFromDownloadUrl(url: unknown): string {
  if (typeof url !== "string") return "";
  const encoded = url.split("/o/")[1]?.split("?")[0];
  if (!encoded) return "";
  try {
    return decodeURIComponent(encoded);
  } catch {
    return "";
  }
}

/** A download address for `path` in the same place (origin and bucket) as `at`. */
export function downloadUrlFor(at: { origin: string; bucket: string }, path: string, token: string): string {
  return `${at.origin}/v0/b/${at.bucket}/o/${encodeURIComponent(path)}?alt=media&token=${encodeURIComponent(token)}`;
}
