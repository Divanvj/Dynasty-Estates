"use client";

import Link from "next/link";
import { countOf } from "@/lib/formatters";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useEffect, useState } from "react";

import PropertyCardPhotos from "@/components/property-card-photos";
import { PageHeading, secondaryButtonClass } from "@/components/dashboard-ui";
import {
  AreaIcon,
  BathIcon,
  BedIcon,
  HeartIcon,
  LocationPinIcon,
  XMarkIcon,
} from "@/components/icons";
import { auth } from "@/lib/firebase";
import { getPropertyList, type PropertyRecord } from "@/lib/property-data";
import { getSavedPropertyIds, importBrowserSaves, setPropertySaved } from "@/lib/saved-properties";
import { useAuthHref } from "@/lib/use-return-path";

export default function SavedPropertiesPage() {
  // Sign-in returns to this page (S1-7).
  const signInHref = useAuthHref();
  const [user, setUser] = useState<User | null>(null);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function loadSavedHomes(currentUser: User | null) {
      setLoading(true);
      try {
        const allProperties = await getPropertyList();
        // Saves belong to an account. Signed out there is nothing to show; the
        // page asks the visitor to sign in instead of reading a browser-only list.
        if (!currentUser) {
          setProperties([]);
          return;
        }
        // Homes saved in this browser by the old signed-out list move into the
        // account once, so nobody loses a shortlist they made before.
        await importBrowserSaves(currentUser.uid);
        const savedIds = await getSavedPropertyIds(currentUser.uid);

        // A new visitor has saved nothing, so the list is empty. It used to be
        // seeded with two sample homes they never saved.
        setProperties(allProperties.filter((p) => savedIds.includes(p.id)));
      } catch (err) {
        // Showing two demo homes here made a failed catalogue load look like a
        // saved list. Report it instead.
        console.error("Error loading saved properties:", err);
        setProperties([]);
        setMessage(
          err instanceof Error
            ? `${err.message} Please reload the page.`
            : "Unable to load your saved properties. Please reload the page.",
        );
      } finally {
        setLoading(false);
      }
    }

    if (!auth) {
      void loadSavedHomes(null);
      return;
    }

    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      void loadSavedHomes(currentUser);
    });
  }, []);

  async function removeProperty(id: string) {
    if (!user) return;
    try {
      await setPropertySaved(user.uid, id, false);
      setProperties((prev) => prev.filter((p) => p.id !== id));
      setMessage("Removed from your saved homes.");
      setTimeout(() => setMessage(""), 3000);
    } catch (error) {
      console.error("Could not remove the saved home:", error);
      setMessage("Couldn't remove that home. Try again.");
    }
  }

  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-8 text-slate-900 md:px-8 dark:text-white">
      <div className="mx-auto max-w-6xl">
        <PageHeading
          title="Saved homes"
          description="Kept with your account, so they are there on every device."
          action={
            properties.length > 1 ? (
              <Link href="/compare" className={secondaryButtonClass}>
                Compare
              </Link>
            ) : undefined
          }
        />

        {message && (
          <p className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{message}</p>
        )}

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-80 rounded-panel border border-white/60 bg-white/40 animate-pulse dark:bg-surface-panel/60 dark:border-white/10" />
            ))}
          </div>
        ) : !user ? (
          <div className="rounded-panel border border-white/80 bg-white/50 p-12 text-center shadow-sm backdrop-blur-xl dark:bg-surface-panel/80 dark:border-white/10 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white/80 dark:bg-surface-ink/80 shadow-md mb-3 text-slate-600 dark:text-slate-400 border border-slate-200/50 dark:border-white/10">
              <HeartIcon className="h-8 w-8 text-slate-600 dark:text-emerald-400" />
            </div>
            <h3 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">Sign in to see your saved homes</h3>
            <p className="mt-1 text-xs text-slate-600 max-w-md mx-auto dark:text-slate-300">
              Saved homes are kept with your account, so they are there on every device.
            </p>
            <Link
              href={signInHref}
              className="pill-lg mt-5 bg-[var(--brand-teal-deep)] dark:bg-emerald-700 dark:hover:bg-emerald-800 dark:text-white dark:shadow-[0_0_15px_rgba(16,185,129,0.3)] font-bold text-white shadow-md hover:bg-[var(--brand-teal-hover)]"
            >
              Sign in
            </Link>
          </div>
        ) : properties.length === 0 ? (
          <div className="rounded-panel border border-white/80 bg-white/50 p-12 text-center shadow-sm backdrop-blur-xl dark:bg-surface-panel/80 dark:border-white/10 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white/80 dark:bg-surface-ink/80 shadow-md mb-3 text-slate-600 dark:text-slate-400 border border-slate-200/50 dark:border-white/10">
              <HeartIcon className="h-8 w-8 text-slate-600 dark:text-emerald-400" />
            </div>
            <h3 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">No saved homes yet</h3>
            <p className="mt-1 text-xs text-slate-600 max-w-md mx-auto dark:text-slate-300">
              Press Save on any home and it shows here.
            </p>
            <Link
              href="/search"
              className="pill-lg mt-5 bg-[var(--brand-teal-deep)] dark:bg-emerald-700 dark:hover:bg-emerald-800 dark:text-white dark:shadow-[0_0_15px_rgba(16,185,129,0.3)] font-bold text-white shadow-md hover:bg-[var(--brand-teal-hover)]"
            >
              Browse homes
            </Link>
          </div>
        ) : (
          <section className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {properties.map((property, i) => (
              <article
                key={property.id}
                // `relative` anchors the .card-link overlay on the title below;
                // `group` lets the button at the foot react to a hover anywhere
                // on the card, since the whole card is now the target.
                className="group relative overflow-hidden rounded-panel border border-white/80 bg-white/60 shadow-[0_16px_36px_rgba(36,48,50,0.08)] backdrop-blur-xl transition-all hover:shadow-xl dark:bg-surface-panel/75 dark:border-white/10 dark:shadow-[0_16px_36px_rgba(0,0,0,0.4)]"
              >
                <div className="relative h-56 bg-slate-200 dark:bg-surface-ink">
                  <PropertyCardPhotos
                    images={property.gallery?.length ? property.gallery : [property.image]}
                    title={property.title}
                    preload={i === 0}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  {/* z-30: removing is a different action from opening the
                      listing, so it has to stay above the card overlay. */}
                  <div className="absolute top-3 right-3 z-30">
                    <button
                      type="button"
                      onClick={() => void removeProperty(property.id)}
                      title="Remove from saved"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-xs text-white hover:bg-rose-600 transition-colors cursor-pointer"
                    >
                      <XMarkIcon className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="absolute bottom-3 left-3 text-white">
                    <p className="text-xl font-extrabold">{property.price}</p>
                  </div>
                </div>

                <div className="p-5">
                  <span className="badge border border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-surface-ink/80 dark:text-slate-200">
                    {property.type}
                  </span>
                  {/* The card's one real link; `card-link` stretches it over
                      the whole card. See globals.css. */}
                  <h3 className="text-base font-bold text-slate-950 mt-1 dark:text-white">
                    <Link className="card-link" href={`/property/${property.slug || property.id}`}>
                      {property.title}
                    </Link>
                  </h3>
                  <p className="flex items-center gap-1 text-xs text-slate-600 mt-0.5 dark:text-slate-400">
                    <LocationPinIcon className="h-3.5 w-3.5 text-slate-600 shrink-0 dark:text-slate-400" />
                    <span>{property.location}</span>
                  </p>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-200/70 dark:border-white/10 pt-3 text-xs text-slate-600 font-medium dark:text-slate-300">
                    <span className="flex items-center gap-1">
                      <BedIcon className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                      <span>{countOf(property.beds, "bed")}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <BathIcon className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                      <span>{countOf(property.baths, "bath")}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <AreaIcon className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                      <span>{property.area}</span>
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between pt-2">
                    {/* z-30 for the same reason as Remove: comparing is not
                        opening. */}
                    <Link
                      href="/compare"
                      className="relative z-30 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-emerald-300 transition-colors"
                    >
                      Compare
                    </Link>
                    {/* A span, not a link: same destination as the title, so as
                        a link it duplicated the tab stop. */}
                    <span
                      aria-hidden="true"
                      className="rounded-full bg-[var(--brand-teal-deep)] dark:bg-emerald-700 dark:group-hover:bg-emerald-800 dark:text-white dark:shadow-[0_0_15px_rgba(16,185,129,0.3)] px-4 py-1.5 text-xs font-bold text-white shadow-md group-hover:bg-[var(--brand-teal-hover)] transition-all"
                    >
                      View home
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
