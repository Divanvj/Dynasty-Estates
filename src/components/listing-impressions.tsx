"use client";

import { onAuthStateChanged } from "firebase/auth";
import { useEffect } from "react";

import { auth } from "@/lib/firebase";
import { startListTracking } from "@/lib/track-client";

/**
 * Counts listings shown in search, map and home lists and opened from them
 * (tracker 2.19, lib/track-client.ts startListTracking). Mounted once in the
 * root layout; renders nothing. Starts after the first sign-in answer so the
 * owner's own cards are never counted, and starts again if the account changes.
 */
export default function ListingImpressions() {
  useEffect(() => {
    if (!auth) return startListTracking(null);
    let stop: (() => void) | null = null;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      stop?.();
      stop = startListTracking(user?.uid ?? null);
    });
    return () => {
      unsubscribe();
      stop?.();
    };
  }, []);
  return null;
}
