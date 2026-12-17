// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import type { GateKind } from "@/lib/showcase-gate";

import { adminDb } from "./firebase-admin";

/**
 * The Showcase switch (spec docs/superpowers/specs/2026-12-17-showcase-design.md,
 * 7.3), stored server-only: `platform_config` denies every browser read and
 * write in firestore.rules. Off: only developer accounts get a pass. On: the
 * showcase cast (custom claim `showcase: true`) gets one too.
 */
export const SHOWCASE_DOC = "platform_config/showcase";

export type ShowcaseSwitch = { on: boolean; updatedAt: string | null; updatedBy: string | null };

export async function readShowcaseSwitch(): Promise<ShowcaseSwitch> {
  const data = (await adminDb().doc(SHOWCASE_DOC).get()).data();
  return {
    on: data?.on === true,
    updatedAt: typeof data?.updatedAt === "string" ? data.updatedAt : null,
    updatedBy: typeof data?.updatedBy === "string" ? data.updatedBy : null,
  };
}

export async function writeShowcaseSwitch(on: boolean, by: string): Promise<void> {
  await adminDb().doc(SHOWCASE_DOC).set({ on, updatedAt: new Date().toISOString(), updatedBy: by });
}

/**
 * Which pass a signed-in account gets, or null. A developer always gets in;
 * one of the cast only while the switch is on; anyone else never.
 */
export function gateFor(
  decoded: { uid: string; developer?: unknown; role?: unknown; showcase?: unknown },
  switchOn: boolean,
): GateKind | null {
  if (decoded.developer === true || decoded.role === "developer") return "developer";
  if (decoded.showcase === true && switchOn) return "persona";
  return null;
}
