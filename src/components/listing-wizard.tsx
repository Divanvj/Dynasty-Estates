"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import CustomSelect from "@/components/custom-select";
import PredictiveLocationInput from "@/components/predictive-location-input";
import ListingFloorPlanField from "@/components/listing-floor-plan-field";
import ShowDayField from "@/components/listing-show-day-field";
import ListingTourField from "@/components/listing-tour-field";
import ListingPhotoUploader from "@/components/listing-photo-uploader";
import { attentionBoxClass, linkClass, primaryButtonClass, secondaryButtonClass } from "@/components/dashboard-ui";
import {
  AreaIcon,
  ArrowLeftIcon,
  BathIcon,
  BedIcon,
  CarIcon,
  CheckIcon,
} from "@/components/icons";
import {
  createSellerListing,
  formScore,
  updateSellerListing,
  type ListingForEdit,
  type ListingFormData,
  type ListingLifecycleStatus,
} from "@/lib/seller-listings";
import { countOf, formatListingPrice, formatNumber, formatPriceInput, formatZAR } from "@/lib/formatters";
import { statusView } from "@/lib/listing-labels";
import { missingEssentials, planOwnerMove } from "@/lib/listing-status";
import type { BillStatus } from "@/lib/payments";
import { packagesFor } from "@/lib/pricing";
import { SCORE_FIX, type ScoreKey } from "@/lib/listing-score";
import { PUBLIC_LISTING_STATUSES } from "@/lib/types/domain";
import type { ListingPhoto } from "@/lib/photo-intake";

const inputClass =
  "w-full h-[48px] rounded-control border border-white/70 bg-white/60 dark:border-white/10 dark:bg-surface-ink/60 px-4 py-3 text-sm text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 backdrop-blur-md transition-all";

const selectTriggerClass =
  "w-full h-full flex items-center justify-between rounded-control border border-white/70 bg-white/60 dark:border-white/10 dark:bg-surface-ink/60 px-4 text-sm text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 backdrop-blur-md transition-all";

const availableFeatures = [
  { id: "solar_system", label: "Solar power system" },
  { id: "inverter_battery", label: "Battery inverter backup" },
  { id: "borehole", label: "Borehole water" },
  { id: "water_tanks", label: "Rainwater tanks (JoJo)" },
  { id: "security_estate", label: "24h manned security estate" },
  { id: "swimming_pool", label: "Swimming pool" },
  { id: "garden", label: "Private garden" },
  { id: "pet_friendly", label: "Pet friendly" },
  { id: "flatlet", label: "Separate flatlet / cottage" },
  { id: "staff_quarters", label: "Staff accommodation" },
  { id: "study", label: "Home office / study" },
  { id: "fibre_ready", label: "Fibre ready" },
];

const provinces = [
  "Gauteng",
  "Western Cape",
  "KwaZulu-Natal",
  "Eastern Cape",
  "Free State",
  "Mpumalanga",
  "Limpopo",
  "North West",
  "Northern Cape",
];

/**
 * The unfinished new listing is kept in this browser per account:
 * "dynasty_seller_wizard_autosave:<uid>". It used to be one key for the whole
 * browser, so whoever signed in next on the same device was offered the
 * previous person's draft (owner, 24 Nov 2026). That shared copy can't be
 * traced to its owner, so it is deleted unread.
 */
const LEGACY_AUTOSAVE_KEY = "dynasty_seller_wizard_autosave";
function autosaveKey(uid: string | null | undefined): string | null {
  return uid ? `${LEGACY_AUTOSAVE_KEY}:${uid}` : null;
}

/*
  Nothing is answered for the lister. This used to start as a rental apartment
  with 3 beds, 2 baths, 2 garages, 850 m² of land, 380 m² of floor, a 12-month
  lease and solar, a manned security estate and a garden already ticked, so
  anyone who skipped a step published details that were not theirs.
*/
const defaultFormData: ListingFormData = {
  ownerId: "",
  title: "",
  location: "",
  suburb: "",
  city: "",
  province: "",
  price: "",
  type: "",
  // For Sale is the side the whole site opens on.
  listingType: "sale",
  leaseTerm: "",
  depositRequired: "",
  furnishedStatus: "",
  beds: undefined,
  baths: undefined,
  parking: undefined,
  erfSizeSqm: undefined,
  floorSizeSqm: undefined,
  monthlyLevy: "",
  ratesAndTaxes: "",
  features: [],
  description: "",
  // Photos come only from the checked uploader; the cover is photos[0].
  image: "",
  gallery: [],
  photos: [],
  status: "Draft",
};

/** A number box as typed: empty means not answered, not 0. */
const numberOrEmpty = (raw: string): number | undefined => (raw === "" ? undefined : Number(raw));

function readDraft(key: string | null): string | null {
  if (typeof window === "undefined" || !key) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Opening the wizard on an existing listing (/seller/listings/[id]/edit). */
export type ListingWizardEdit = {
  listingId: string;
  loaded: ListingForEdit;
  /**
   * From the account's role claim: agents and admins may keep a listing live
   * (firestore.rules), so their edits keep its status. A private seller's
   * edits to a filed listing go back to moderation.
   */
  canPublish: boolean;
  /** Where to go after saving or on "Back". */
  returnTo: string;
  /** A listing-score item to fix: opens its step and scrolls to `#fix-<key>`. */
  fix?: ScoreKey;
};

/** Brings a listing-score item's field into view and focuses it. */
function revealFix(key: ScoreKey) {
  const target = document.getElementById(`fix-${key}`);
  if (!target) return;
  target.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const field = target.querySelector<HTMLElement>("input:not([type=hidden]), textarea, button, [tabindex]");
  field?.focus({ preventScroll: true });
}

/**
 * The listing wizard. Without `edit` it files a new listing (/seller/listings/new);
 * with it, the same six steps edit one of the account's listings. The caller
 * supplies the RoleGuard.
 */
/** `doneHref`: where a new listing goes once saved, and where "back" leads (an edit uses `edit.returnTo`). */
export default function ListingWizard({ edit, doneHref = "/seller/portal" }: { edit?: ListingWizardEdit; doneHref?: string }) {
  const agentDone = doneHref.startsWith("/agent");
  const router = useRouter();
  // Use the shared auth context rather than a private listener: it resolves the
  // Firebase user and the demo session, and does not silently give up when
  // Firebase is unconfigured.
  const { user: firebaseUser, demoUser, loading: authLoading } = useAuth();
  const user = firebaseUser ?? demoUser;
  const draftKey = autosaveKey(user?.uid);

  // The old browser-wide draft belonged to whoever used this device last.
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_AUTOSAVE_KEY);
    } catch {
      // Storage blocked
    }
  }, []);
  const [currentStep, setCurrentStep] = useState<number>(edit?.fix ? SCORE_FIX[edit.fix].step : 1);
  const stepsRef = useRef<HTMLDivElement>(null);
  // A long step left the next one opening half-way down.
  function goToStep(step: number) {
    setCurrentStep(step);
    stepsRef.current?.scrollIntoView({ block: "start" });
  }

  // Opened from the listing score: bring the field into view and focus it.
  useEffect(() => {
    if (edit?.fix) revealFix(edit.fix);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Form State initialized cleanly to defaultFormData to match SSR
  const [formData, setFormData] = useState<ListingFormData>(edit ? edit.loaded.form : defaultFormData);

  // What saving does to the listing's status when editing.
  const currentStatus = edit?.loaded.status;
  const isDraft = !edit || currentStatus === "Draft";
  const wasLive = currentStatus ? (PUBLIC_LISTING_STATUSES as readonly string[]).includes(currentStatus) : false;
  // An agent's edit keeps a live listing live. A paused listing's edits go for
  // review, an agent's too (firestore.rules, lister console A2): keeping it
  // paused would let a moderator's pause be edited around. A sent-back
  // listing's fixes go for review: kept as "Needs changes", no moderator saw them.
  const isPaused = currentStatus === "Paused";
  const keepsStatus = Boolean(edit?.canPublish) && !isPaused && currentStatus !== "Needs changes";
  // Whether putting it back on the market first would skip review (an agent's own pause, under 30 days).
  const [openedAt] = useState(() => new Date().toISOString());
  const putBackSkipsReview = (() => {
    if (!edit?.canPublish || !isPaused) return false;
    const plan = planOwnerMove({ status: "Paused", pausedBy: edit.loaded.pausedBy, pausedAt: edit.loaded.pausedAt }, "putBack", openedAt);
    return plan.ok && plan.status !== "Submitted";
  })();
  // Saving either keeps the listing's status (an agent's live edit) or sends it
  // for review: the browser saves a draft and the server sends it (lister console A3).
  const saveTarget: "keep" | "submit" = edit && !isDraft && keepsStatus ? "keep" : "submit";
  const saveLabel = !edit || isDraft ? "Send for review" : keepsStatus ? "Save changes" : "Save and send for review";

  // The listing as last saved here. After a draft is saved but not sent, the
  // next try updates it instead of filing a second listing.
  const [saved, setSaved] = useState<{
    listingId: string;
    physicalPropertyId: string | null;
    existingPhotoIds: string[];
    form: Pick<ListingFormData, "photos" | "floorPlan" | "title">;
  } | null>(null);

  // A lister who pays per listing (a private seller, or an agent awaiting
  // verification) chooses its package before sending it for review.
  const [packageInfo, setPackageInfo] = useState<{
    needsPackage: boolean;
    package: { name: string; status: BillStatus; label: string; next: string; item: { kind: string; packageId?: string } | null } | null;
  } | null>(null);
  const [chosenPackage, setChosenPackage] = useState<string | null>(null);
  const listingIdForPackage = edit?.listingId ?? "";
  useEffect(() => {
    if (!firebaseUser) return;
    let cancelled = false;
    void (async () => {
      try {
        const query = listingIdForPackage ? `?listingId=${encodeURIComponent(listingIdForPackage)}` : "";
        const response = await fetch(`/api/account/plan${query}`, { headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}` } });
        if (!response.ok || cancelled) return;
        const body = (await response.json()) as NonNullable<typeof packageInfo>;
        if (cancelled) return;
        setPackageInfo({ needsPackage: Boolean(body.needsPackage), package: body.package ?? null });
        // Their own earlier choice, if it can still change.
        const earlier = body.package?.item?.packageId;
        if (earlier && (body.package?.status === "not_paid" || body.package?.status === "invoice_sent")) setChosenPackage(earlier);
      } catch {
        // The server checks the package again when the listing is sent.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, listingIdForPackage]);
  const offeredPackages = packagesFor(formData.listingType === "rent" ? "rent" : "sale");
  const packageChoice = offeredPackages.some((p) => p.id === chosenPackage) ? chosenPackage : null;
  const packageFixed = packageInfo?.package && ["proof_uploaded", "paid", "free"].includes(packageInfo.package.status) ? packageInfo.package : null;
  const needsChoice = saveTarget === "submit" && Boolean(packageInfo?.needsPackage) && !packageFixed;
  const packageMissing = needsChoice && !packageChoice;
  const packageReasonId = useId();

  // A new listing's form is autosaved in this browser; an edit is not, so it
  // can never overwrite the draft of a listing still being written.
  function persist(updated: ListingFormData) {
    if (edit || !draftKey) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(updated));
    } catch {
      // Storage full or unavailable
    }
  }

  // The draft found on arrival, read once per account. Reading it live offered
  // people the form they were busy typing as "a draft from a previous session",
  // and its Discard deleted what they had just written.
  const [foundDraft, setFoundDraft] = useState<{ key: string | null; raw: string | null }>({ key: null, raw: null });
  if (draftKey !== foundDraft.key) setFoundDraft({ key: draftKey, raw: readDraft(draftKey) });
  const savedDraftRaw = foundDraft.raw;
  const [draftDismissed, setDraftDismissed] = useState(false);

  function handleRestoreDraft() {
    if (savedDraftRaw) {
      try {
        const parsed = JSON.parse(savedDraftRaw) as Partial<ListingFormData>;
        setFormData((prev) => ({ ...prev, ...parsed }));
      } catch {
        // ignore
      }
    }
    setDraftDismissed(true);
  }

  function handleDiscardDraft() {
    try {
      // Only the offered draft: anything typed since has replaced it.
      if (draftKey && readDraft(draftKey) === savedDraftRaw) localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
    setDraftDismissed(true);
  }

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Accessible unique IDs for form fields
  const titleId = useId();
  const suburbId = useId();
  const cityId = useId();
  const provinceId = useId();
  const typeId = useId();
  const erfId = useId();
  const floorId = useId();
  const bedsId = useId();
  const bathsId = useId();
  const parkingId = useId();
  const priceId = useId();
  const levyId = useId();
  const ratesId = useId();
  const descId = useId();
  const leaseTermId = useId();
  const depositId = useId();
  const furnishedId = useId();


  // 3. Trigger Autosave on form changes
  function updateField<K extends keyof ListingFormData>(key: K, value: ListingFormData[K]) {
    setFormData((prev) => {
      const updated = { ...prev, [key]: value };
      persist(updated);
      return updated;
    });
  }

  function updateFields(patch: Partial<ListingFormData>) {
    setFormData((prev) => {
      const updated = { ...prev, ...patch };
      persist(updated);
      return updated;
    });
  }

  function updatePhotos(update: (previous: ListingPhoto[]) => ListingPhoto[]) {
    setFormData((prev) => {
      const updated = { ...prev, photos: update(prev.photos ?? []) };
      persist(updated);
      return updated;
    });
  }

  // Only checked uploads count. A draft autosaved before the uploader existed
  // may still carry a pasted `image` URL, which is deliberately ignored.
  const coverUrl = formData.photos?.[0]?.url ?? "";

  function toggleFeature(featureId: string) {
    const current = formData.features ?? [];
    const next = current.includes(featureId)
      ? current.filter((item) => item !== featureId)
      : [...current, featureId];
    updateField("features", next);
  }

  // The number the listing gets on saving (`lib/listing-score.ts`).
  const { score: qualityScore, items: scoreItems } = formScore({ ...formData, image: coverUrl });
  const scoreToDo = scoreItems.filter((item) => !item.done);

  function fixScoreItem(key: ScoreKey) {
    goToStep(SCORE_FIX[key].step);
    // The step renders on this click; its field exists by the next frame.
    requestAnimationFrame(() => revealFix(key));
  }

  /** "draft" saves a draft; "submit" saves a draft and sends it for review; "keep" saves an agent's edit as it stands. */
  async function handleComplete(target: "draft" | "submit" | "keep") {
    if (!user) {
      setError("Please sign in before saving or submitting your listing.");
      return;
    }

    // A draft can wait for the rest.
    const missing =
      target === "draft"
        ? missingEssentials({ ...formData, image: coverUrl }).filter((item) => ["a headline", "the price", "the rent", "a description"].includes(item))
        : missingEssentials({ ...formData, image: coverUrl });
    if (missing.length > 0) {
      setError(`Still needed: ${missing.join(", ")}.`);
      return;
    }
    if (target === "submit" && packageMissing) {
      goToStep(6);
      setError("Choose a package to send it for review.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      // Sending for review is the server's move: the browser only saves a draft.
      const status: ListingLifecycleStatus = target === "keep" && edit ? edit.loaded.status : "Draft";
      const province = formData.province ?? "";
      const fullLocation = [formData.suburb, formData.city, province].filter(Boolean).join(", ");
      const listing: ListingFormData = {
        ...formData,
        province,
        // Stamp ownership from the live session rather than from form state, so
        // it cannot drift or be edited through the autosaved draft.
        ownerId: user.uid,
        image: coverUrl,
        gallery: [],
        location: fullLocation,
        status,
      };

      const before = saved ?? (edit ? { listingId: edit.listingId, ...edit.loaded } : null);
      let listingId: string;
      let physicalPropertyId: string | null;
      if (before) {
        await updateSellerListing(before.listingId, before, listing, status);
        listingId = before.listingId;
        physicalPropertyId = before.physicalPropertyId;
      } else {
        const created = await createSellerListing(listing);
        listingId = created.id;
        physicalPropertyId = created.physicalPropertyId;
        if (draftKey) localStorage.removeItem(draftKey);
      }
      const photos = listing.photos ?? [];
      setSaved({ listingId, physicalPropertyId, existingPhotoIds: photos.map((p) => p.id), form: { photos, floorPlan: listing.floorPlan, title: listing.title } });

      if (target === "submit") {
        let reason = "";
        try {
          const response = await fetch(`/api/listings/${listingId}/status`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${firebaseUser ? await firebaseUser.getIdToken() : ""}`, "Content-Type": "application/json" },
            body: JSON.stringify({ move: "submit", ...(needsChoice && packageChoice ? { packageId: packageChoice } : {}) }),
          });
          if (!response.ok) {
            const body = (await response.json().catch(() => null)) as { error?: string } | null;
            reason = body?.error ?? "try again in a moment.";
          }
        } catch {
          reason = "the connection dropped. Try again in a moment.";
        }
        if (reason) {
          setError(`Saved as a draft, but it wasn't sent for review: ${reason}`);
          return;
        }
      }
      router.push(edit ? edit.returnTo : doneHref);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to save listing.");
    } finally {
      setLoading(false);
    }
  }

  const steps = [
    { num: 1, label: "Location" },
    { num: 2, label: "The home" },
    { num: 3, label: "Features" },
    { num: 4, label: "Price" },
    { num: 5, label: "Photos" },
    { num: 6, label: "Check" },
  ];

  return (
      <main className="min-h-screen bg-[var(--background)] px-4 py-8 text-slate-900 md:px-8 dark:text-white">
      <div className="mx-auto max-w-4xl">
        {/* Navigation Bar */}
        <div className="mb-6 flex items-center justify-between rounded-card border border-white/70 bg-white/40 px-3.5 sm:px-5 py-3 shadow-[0_10px_25px_rgba(36,48,50,0.08)] backdrop-blur-xl dark:bg-surface-panel/80 dark:border-white/10 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
          <Link href={edit ? edit.returnTo : doneHref} className="tap-44 relative flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-950 transition-colors dark:text-white">
            <ArrowLeftIcon className="h-4 w-4" />
            <span className="hidden sm:inline">{edit ? "Back to the listing" : agentDone ? "Back to your listings" : "Back to seller portal"}</span>
            <span className="sm:hidden">{edit ? "Listing" : agentDone ? "Listings" : "Portal"}</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">Step {currentStep} of 6</span>
            <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border dark:border-emerald-500/30">
              Listing score {qualityScore}
            </span>
          </div>
        </div>

        {/* Editing: which listing, and what saving will do to it. */}
        {edit && (
          <div className="mb-4 space-y-2 rounded-2xl border border-slate-200 bg-white/70 px-4 py-3 text-sm text-slate-700 dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300">
            <p>
              <span className="font-semibold text-slate-900 dark:text-white">Editing:</span> {edit.loaded.form.title || "Untitled property"}{" "}
              <span className="text-slate-500 dark:text-slate-400">({statusView(edit.loaded).label})</span>
            </p>
            {edit.loaded.status === "Needs changes" && edit.loaded.moderationFeedback ? (
              <p>
                <span className="font-semibold text-slate-900 dark:text-white">Moderator&rsquo;s note:</span> &ldquo;{edit.loaded.moderationFeedback}&rdquo;
              </p>
            ) : null}
            {isPaused ? (
              <p role="note" className="text-amber-900 dark:text-amber-200">
                Saving sends this listing for review. It goes back on the market once approved.
                {putBackSkipsReview ? " To skip review, put it back on the market first, then edit it." : ""}
              </p>
            ) : !keepsStatus && !isDraft ? (
              <p role="note" className="text-amber-900 dark:text-amber-200">
                {wasLive
                  ? "This listing is live. When you save, your changes go to a moderator and the listing is hidden from buyers until it is approved again."
                  : "When you save, your changes go to a moderator for review."}
              </p>
            ) : null}
          </div>
        )}

        {/* Draft Restore Alert */}
        {!edit && savedDraftRaw && !draftDismissed && (
          <div className={`mb-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center ${attentionBoxClass}`}>
            <span>You have an unfinished listing from earlier.</span>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" onClick={handleRestoreDraft} className={primaryButtonClass}>
                Restore
              </button>
              <button type="button" onClick={handleDiscardDraft} className={secondaryButtonClass}>
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Wizard Progress Bar */}
        <div ref={stepsRef} className="mb-6 grid scroll-mt-24 grid-cols-6 gap-2">
          {steps.map((step) => (
            <button
              key={step.num}
              type="button"
              aria-current={currentStep === step.num ? "step" : undefined}
              onClick={() => goToStep(step.num)}
              className={`rounded-2xl p-2.5 text-center text-xs transition-all cursor-pointer ${
                currentStep === step.num
                  ? "border border-[var(--brand-teal-deep)] bg-[var(--brand-teal-deep)] text-white shadow-md dark:border-emerald-500/50 dark:bg-emerald-700 dark:text-white dark:shadow-[0_0_15px_rgba(16,185,129,0.35)]"
                  : currentStep > step.num
                  ? "border border-emerald-300 bg-emerald-100/70 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300"
                  : "border border-white/60 bg-white/30 text-slate-600 dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-400 hover:bg-white/50 dark:hover:bg-surface-panel"
              }`}
            >
              {/* Six labels don't fit side by side on a phone: numbers only there. */}
              <span className="block font-semibold">
                {step.num}<span className="sr-only sm:not-sr-only">. {step.label}</span>
              </span>
            </button>
          ))}
        </div>

        {/* Wizard Body */}
        <div className="rounded-panel border border-white/75 bg-white/45 p-6 shadow-[0_20px_45px_rgba(36,48,50,0.1)] backdrop-blur-xl md:p-8 dark:bg-surface-panel/80 dark:border-white/10 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
          {/* STEP 1: Location */}
          {currentStep === 1 && (
            <section className="space-y-5">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">Headline and location</h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">What you are listing, and where it is.</p>
              </div>

              <div className="space-y-4 pt-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Listing type *
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      aria-pressed={formData.listingType === "sale"}
                      onClick={() => updateField("listingType", "sale")}
                      className={`flex flex-col items-center justify-center gap-1 rounded-2xl border p-3.5 text-center transition-all cursor-pointer ${
                        formData.listingType !== "rent"
                          ? "border-emerald-600 bg-emerald-50/90 text-emerald-950 font-bold shadow-sm ring-2 ring-emerald-500/20 dark:border-emerald-500/50 dark:bg-emerald-500/20 dark:text-emerald-300 dark:shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "border-white/70 bg-white/40 text-slate-600 hover:bg-white/60 font-medium dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel"
                      }`}
                    >
                      <span className="text-sm font-bold">For Sale</span>
                      <span className="text-xs text-slate-600 dark:text-slate-400">Find a buyer</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={formData.listingType === "rent"}
                      onClick={() => updateField("listingType", "rent")}
                      className={`flex flex-col items-center justify-center gap-1 rounded-2xl border p-3.5 text-center transition-all cursor-pointer ${
                        formData.listingType === "rent"
                          ? "border-emerald-600 bg-emerald-50/90 text-emerald-950 font-bold shadow-sm ring-2 ring-emerald-500/20 dark:border-emerald-500/50 dark:bg-emerald-500/20 dark:text-emerald-300 dark:shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "border-white/70 bg-white/40 text-slate-600 hover:bg-white/60 font-medium dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel"
                      }`}
                    >
                      <span className="text-sm font-bold">To Rent</span>
                      <span className="text-xs text-slate-600 dark:text-slate-400">Find a tenant</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor={titleId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Headline *
                  </label>
                  <input
                    id={titleId}
                    value={formData.title}
                    onChange={(e) => updateField("title", e.target.value)}
                    placeholder={
                      formData.listingType === "rent"
                        ? "e.g. Modern Waterkloof Furnished Rental Villa"
                        : "e.g. Modern Waterkloof Family Estate with Solar"
                    }
                    className={inputClass}
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <PredictiveLocationInput
                      id={suburbId}
                      label="Suburb"
                      type="suburb"
                      value={formData.suburb || ""}
                      selectedCity={formData.city}
                      onChange={(val) => updateField("suburb", val)}
                      onSelectLocation={(data) => {
                        const patch: Partial<ListingFormData> = { suburb: data.name };
                        if (data.city) patch.city = data.city;
                        if (data.province) patch.province = data.province;
                        updateFields(patch);
                      }}
                      placeholder="e.g. Waterkloof, Camps Bay..."
                    />
                  </div>
                  <div>
                    <PredictiveLocationInput
                      id={cityId}
                      label="City / metro"
                      type="city"
                      value={formData.city || ""}
                      onChange={(val) => updateField("city", val)}
                      onSelectLocation={(data) => {
                        updateFields({
                          city: data.name,
                          province: data.province || formData.province,
                        });
                      }}
                      placeholder="e.g. Polokwane, Pretoria, Cape Town..."
                    />
                  </div>
                  <div>
                    <label htmlFor={provinceId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Province *
                    </label>
                    <CustomSelect
                      id={provinceId}
                      value={formData.province ?? ""}
                      onChange={(p) => updateField("province", p)}
                      options={provinces}
                      placeholder="Choose a province"
                      className="h-[48px]"
                      buttonClassName={selectTriggerClass}
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* STEP 2: Specs */}
          {currentStep === 2 && (
            <section className="space-y-5">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">The home</h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Type, size and rooms.</p>
              </div>

              <div className="grid gap-4 pt-2 md:grid-cols-2">
                <div>
                  <label htmlFor={typeId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Property type *
                  </label>
                  <CustomSelect
                    id={typeId}
                    value={formData.type}
                    onChange={(t) => updateField("type", t)}
                    placeholder="Choose a type"
                    options={[
                      { value: "House", label: "Freehold house" },
                      { value: "Villa", label: "Luxury villa" },
                      { value: "Estate Home", label: "Security estate home" },
                      { value: "Townhouse", label: "Townhouse / simplex" },
                      { value: "Apartment", label: "Apartment / penthouse" },
                      { value: "Farm", label: "Farm / smallholding" },
                    ]}
                    className="h-[48px]"
                    buttonClassName={selectTriggerClass}
                  />
                </div>
                <div>
                  <label htmlFor={erfId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Erf / land size (m²)
                  </label>
                  <input
                    id={erfId}
                    type="number"
                    value={formData.erfSizeSqm ?? ""}
                    min="0"
                    onChange={(e) => updateField("erfSizeSqm", numberOrEmpty(e.target.value))}
                    placeholder="e.g. 950"
                    className={inputClass}
                  />
                </div>
                <div id="fix-size" className="scroll-mt-24">
                  <label htmlFor={floorId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Floor area (m²)
                  </label>
                  <input
                    id={floorId}
                    type="number"
                    value={formData.floorSizeSqm ?? ""}
                    min="0"
                    onChange={(e) => updateField("floorSizeSqm", numberOrEmpty(e.target.value))}
                    placeholder="e.g. 420"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor={bedsId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Bedrooms *
                  </label>
                  <input
                    id={bedsId}
                    type="number"
                    min="0"
                    value={formData.beds ?? ""}
                    onChange={(e) => updateField("beds", numberOrEmpty(e.target.value))}
                    placeholder="e.g. 3"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor={bathsId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Bathrooms *
                  </label>
                  <input
                    id={bathsId}
                    type="number"
                    min="0"
                    step="0.5"
                    value={formData.baths ?? ""}
                    onChange={(e) => updateField("baths", numberOrEmpty(e.target.value))}
                    placeholder="e.g. 2"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor={parkingId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Parking / garages
                  </label>
                  <input
                    id={parkingId}
                    type="number"
                    min="0"
                    value={formData.parking ?? ""}
                    onChange={(e) => updateField("parking", numberOrEmpty(e.target.value))}
                    placeholder="e.g. 2"
                    className={inputClass}
                  />
                </div>
              </div>
            </section>
          )}

          {/* STEP 3: Features */}
          {currentStep === 3 && (
            <section className="space-y-5">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">Features and amenities</h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Tick what the home has.</p>
              </div>

              <div id="fix-backup" className="grid scroll-mt-24 gap-3 pt-2 sm:grid-cols-2 md:grid-cols-3">
                {availableFeatures.map((feat) => {
                  const isChecked = (formData.features ?? []).includes(feat.id);
                  return (
                    <button
                      key={feat.id}
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() => toggleFeature(feat.id)}
                      className={`flex items-center gap-3 rounded-control border p-3.5 text-left text-xs transition-all cursor-pointer ${
                        isChecked
                          ? "border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm dark:border-emerald-500/50 dark:bg-emerald-500/20 dark:text-emerald-300 dark:shadow-[0_0_12px_rgba(16,185,129,0.25)] font-bold"
                          : "border-white/60 bg-white/40 text-slate-700 hover:bg-white/60 font-medium dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel"
                      }`}
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${isChecked ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-700" : "border-slate-300 bg-white dark:border-white/20 dark:bg-surface-ink/80"}`}>
                        {isChecked ? <CheckIcon className="h-3.5 w-3.5 text-white" /> : null}
                      </span>
                      <span>{feat.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* STEP 4: Financials */}
          {currentStep === 4 && (
            <section className="space-y-5">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">
                  {formData.listingType === "rent" ? "Rent and lease" : "Price and monthly costs"}
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {formData.listingType === "rent"
                    ? "What a tenant pays, and for how long."
                    : "What a buyer pays, once and every month."}
                </p>
              </div>

              {formData.listingType === "rent" ? (
                <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label htmlFor={priceId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Monthly rent *
                    </label>
                    <input
                      id={priceId}
                      value={formatPriceInput(formData.price)}
                      inputMode="numeric"
                      onChange={(e) => updateField("price", formatPriceInput(e.target.value))}
                      placeholder="e.g. R 28,000"
                      className={inputClass}
                    />
                  </div>
                  <div id="fix-truecost" className="scroll-mt-24">
                    <label htmlFor={depositId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Deposit
                    </label>
                    <input
                      id={depositId}
                      value={formatPriceInput(formData.depositRequired ?? "")}
                      inputMode="numeric"
                      onChange={(e) => updateField("depositRequired", formatPriceInput(e.target.value))}
                      placeholder="e.g. R 28,000"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor={leaseTermId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Lease period
                    </label>
                    <CustomSelect
                      id={leaseTermId}
                      value={formData.leaseTerm ?? ""}
                      placeholder="Choose a period"
                      onChange={(lt) => updateField("leaseTerm", lt)}
                      options={[
                        { value: "6 Months", label: "6 months" },
                        { value: "12 Months", label: "12 months (standard)" },
                        { value: "24 Months", label: "24 months (long term)" },
                        { value: "Flexible / Month-to-Month", label: "Flexible / month-to-month" },
                      ]}
                      className="h-[48px]"
                      buttonClassName={selectTriggerClass}
                    />
                  </div>
                  <div>
                    <label htmlFor={furnishedId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Furnished status
                    </label>
                    <CustomSelect
                      id={furnishedId}
                      value={formData.furnishedStatus ?? ""}
                      placeholder="Choose one"
                      onChange={(fs) => updateField("furnishedStatus", fs)}
                      options={[
                        { value: "Unfurnished", label: "Unfurnished" },
                        { value: "Semi-Furnished", label: "Semi-furnished" },
                        { value: "Fully Furnished", label: "Fully furnished" },
                      ]}
                      className="h-[48px]"
                      buttonClassName={selectTriggerClass}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 pt-2 md:grid-cols-3">
                  <div>
                    <label htmlFor={priceId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Asking price *
                    </label>
                    <input
                      id={priceId}
                      value={formatPriceInput(formData.price)}
                      inputMode="numeric"
                      onChange={(e) => updateField("price", formatPriceInput(e.target.value))}
                      placeholder="e.g. R 4,850,000"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor={levyId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Monthly levy, if any
                    </label>
                    <input
                      id={levyId}
                      value={formatPriceInput(formData.monthlyLevy ?? "")}
                      inputMode="numeric"
                      onChange={(e) => updateField("monthlyLevy", formatPriceInput(e.target.value))}
                      placeholder="e.g. R 2,400"
                      className={inputClass}
                    />
                  </div>
                  <div id="fix-truecost" className="scroll-mt-24">
                    <label htmlFor={ratesId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      Monthly rates and taxes
                    </label>
                    <input
                      id={ratesId}
                      value={formatPriceInput(formData.ratesAndTaxes ?? "")}
                      inputMode="numeric"
                      onChange={(e) => updateField("ratesAndTaxes", formatPriceInput(e.target.value))}
                      placeholder="e.g. R 1,950"
                      className={inputClass}
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STEP 5: Media & Description */}
          {currentStep === 5 && (
            <section className="space-y-5">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">Photos and description</h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Clear photos get more enquiries.</p>
              </div>

              <div className="space-y-4 pt-2">
                <div id="fix-photos" className="scroll-mt-24">
                  <p className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Photos * <span className="normal-case tracking-normal font-normal text-slate-600 dark:text-slate-400">(the first is the cover)</span>
                  </p>
                  <ListingPhotoUploader
                    ownerId={user?.uid ?? null}
                    authLoading={authLoading}
                    photos={formData.photos ?? []}
                    onPhotosChange={updatePhotos}
                  />
                </div>
                <div id="fix-showday" className="scroll-mt-24">
                  <ShowDayField
                    value={formData.onShow}
                    onChange={(onShow) => updateField("onShow", onShow)}
                  />
                </div>
                <div id="fix-floorplan" className="scroll-mt-24">
                  <ListingFloorPlanField
                    ownerId={user?.uid ?? null}
                    authLoading={authLoading}
                    floorPlan={formData.floorPlan}
                    onChange={(floorPlan) => updateField("floorPlan", floorPlan)}
                  />
                </div>
                <div id="fix-tour" className="scroll-mt-24">
                  <ListingTourField
                    value={formData.virtualTourUrl}
                    onChange={(url) => updateField("virtualTourUrl", url)}
                  />
                </div>
                <div id="fix-description" className="scroll-mt-24">
                  <label htmlFor={descId} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                    Property description *
                  </label>
                  <textarea
                    id={descId}
                    rows={6}
                    value={formData.description}
                    onChange={(e) => updateField("description", e.target.value)}
                    placeholder="Detail the indoor/outdoor flow, entertaining patio, security features, and location appeal..."
                    className={inputClass}
                  />
                </div>
              </div>
            </section>
          )}

          {/* STEP 6: Review, Preview & Submit */}
          {currentStep === 6 && (
            <section className="space-y-6">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">Check and send</h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">This is how buyers will see it.</p>
              </div>

              {/* Quality Score Breakdown */}
              <div className="rounded-card border border-white/80 bg-white/70 p-5 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-surface-panel">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Listing score</h2>
                    <p className="mt-1 text-4xl font-light text-slate-950 tabular-nums dark:text-white">{qualityScore}/100</p>
                  </div>
                  <span className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${qualityScore >= 80 ? "border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300" : "border-amber-200 bg-amber-100 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300"}`}>
                    {qualityScore >= 80 ? "Good" : "Can be improved"}
                  </span>
                </div>
                {scoreToDo.length > 0 && (
                  <div className="mt-4 border-t border-slate-200/70 pt-3 dark:border-white/10">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">To raise it</p>
                    <ul className="mt-2 space-y-2 text-sm text-slate-700 dark:text-slate-300">
                      {scoreToDo.map((item) => (
                        <li key={item.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <span>
                            {item.label} <span className="tabular-nums text-slate-500 dark:text-slate-400">+{item.points}</span>
                          </span>
                          <button type="button" onClick={() => fixScoreItem(item.key)} className={linkClass}>
                            {SCORE_FIX[item.key].label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Live Preview Card */}
              <div className="rounded-card border border-white/80 bg-white/50 p-4 shadow-lg backdrop-blur-xl dark:bg-surface-ink/60 dark:border-white/10">
                <p className="mb-3 text-xs uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">Preview</p>
                <div className="overflow-hidden rounded-control border border-white/70 bg-white/70 shadow-sm md:flex dark:bg-surface-panel/90 dark:border-white/10">
                  {coverUrl ? (
                    <div
                      className="h-48 w-full bg-cover bg-center md:h-auto md:w-56"
                      style={{ backgroundImage: `url(${coverUrl})` }}
                    />
                  ) : (
                    <div className="flex h-48 w-full items-center justify-center bg-slate-200/70 text-xs font-semibold text-slate-600 md:h-auto md:w-56 dark:bg-surface-ink dark:text-slate-400">
                      No photo yet
                    </div>
                  )}
                  <div className="flex-1 p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          formData.listingType === "rent"
                            ? "bg-amber-100 text-amber-900 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30"
                            : "bg-emerald-100 text-emerald-900 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30"
                        }`}>
                          {formData.listingType === "rent" ? "To Rent" : "For Sale"}
                        </span>
                        {formData.type && (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-surface-ink/80 dark:border dark:border-white/10 dark:text-slate-300">
                            {formData.type}
                          </span>
                        )}
                        {formData.listingType === "rent" && formData.furnishedStatus && (
                          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-surface-ink/80 dark:border dark:border-white/10 dark:text-slate-300">
                            {formData.furnishedStatus}
                          </span>
                        )}
                      </div>
                      <span className="text-lg font-bold text-slate-900 dark:text-white">
                        {formatListingPrice(formData.price, formData.listingType)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">{formData.title || "Untitled home"}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{[formData.suburb, formData.city, formData.province].filter(Boolean).join(", ") || "No location yet"}</p>
                    <div className="mt-3 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                      {[
                        formData.beds !== undefined && { icon: BedIcon, text: countOf(formData.beds, "bed") },
                        formData.baths !== undefined && { icon: BathIcon, text: countOf(formData.baths, "bath") },
                        formData.parking !== undefined && { icon: CarIcon, text: countOf(formData.parking, "garage") },
                        formData.floorSizeSqm && { icon: AreaIcon, text: `${formatNumber(formData.floorSizeSqm)} m²` },
                      ].map((spec) =>
                        spec ? (
                          <span key={spec.text} className="flex items-center gap-1">
                            <spec.icon className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                            <span>{spec.text}</span>
                          </span>
                        ) : null,
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {needsChoice ? (
                <fieldset className="rounded-card border border-white/80 bg-white/70 p-5 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-surface-panel">
                  <legend className="sr-only">Choose a package</legend>
                  <h2 aria-hidden="true" className="text-sm font-semibold text-slate-900 dark:text-white">Choose a package</h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">We check your listing and e-mail you an invoice. It goes live once both are done.</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    {offeredPackages.map((p) => (
                      <label
                        key={p.id}
                        className={`flex cursor-pointer flex-col gap-1 rounded-2xl border p-4 text-sm transition-colors ${
                          packageChoice === p.id
                            ? "border-[var(--brand-teal-deep)] bg-emerald-50/80 dark:border-emerald-500/60 dark:bg-emerald-500/10"
                            : "border-slate-200 bg-white/70 hover:border-slate-300 dark:border-white/10 dark:bg-surface-ink/60 dark:hover:border-white/20"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="listing-package"
                            value={p.id}
                            checked={packageChoice === p.id}
                            onChange={() => {
                              setChosenPackage(p.id);
                              if (error === "Choose a package to send it for review.") setError("");
                            }}
                            className="h-4 w-4 accent-[var(--brand-teal-deep)]"
                          />
                          <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {p.durationDays} days live · <span className="tabular-nums">{formatZAR(p.priceZAR)}</span>
                        </span>
                        <span className="text-xs text-slate-600 dark:text-slate-400">{p.note}</span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">Its days start when it goes live, so the time in review isn&rsquo;t counted.</p>
                  {packageMissing ? (
                    <p id={packageReasonId} className="mt-2 text-sm font-medium text-amber-900 dark:text-amber-200">
                      Choose a package to send it for review.
                    </p>
                  ) : null}
                </fieldset>
              ) : packageFixed ? (
                <div className="rounded-card border border-white/80 bg-white/70 p-5 text-sm shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-surface-panel">
                  <p className="text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">Package:</span> {packageFixed.name || "Chosen"} · {packageFixed.label}
                  </p>
                  {packageFixed.next ? <p className="mt-1 text-slate-600 dark:text-slate-400">{packageFixed.next}</p> : null}
                </div>
              ) : null}

              {error && (
                <div role="alert" className="rounded-2xl border border-rose-300/40 bg-rose-100/70 dark:bg-rose-950/40 dark:border-rose-500/30 dark:text-rose-200 p-3 text-xs text-rose-800">
                  {error}
                </div>
              )}
            </section>
          )}

          {/* Navigation Controls */}
          <div className="mt-8 flex items-center justify-between border-t border-slate-200/60 dark:border-white/10 pt-5">
            {currentStep > 1 ? (
              <button
                type="button"
                onClick={() => goToStep(currentStep - 1)}
                className="pill-lg border border-slate-300 bg-white/60 font-semibold text-slate-700 hover:bg-white dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:text-white transition-all cursor-pointer"
              >
                Previous step
              </button>
            ) : <div />}

            <div className="flex flex-wrap items-center justify-end gap-3">
              {currentStep < 6 ? (
                <>
                  {/* An edit can be saved from any step: fixing the price
                      shouldn't mean clicking through all six. */}
                  {edit ? (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleComplete(isDraft ? "draft" : saveTarget)}
                      className="pill-lg border border-slate-300 bg-white/70 font-semibold text-slate-800 hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:text-white transition-all cursor-pointer"
                    >
                      {loading ? "Saving…" : isDraft ? "Save as draft" : saveLabel}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => goToStep(currentStep + 1)}
                    className="pill-lg bg-[var(--brand-teal-deep)] font-semibold text-white shadow-md hover:bg-[var(--brand-teal-hover)] dark:bg-emerald-700 dark:text-white dark:border dark:border-emerald-500/50 dark:shadow-[0_0_15px_rgba(16,185,129,0.35)] dark:hover:bg-emerald-800 transition-all cursor-pointer"
                  >
                    Next step
                  </button>
                </>
              ) : (
                <>
                  {isDraft ? (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleComplete("draft")}
                      className="pill-lg border border-slate-300 bg-white/70 font-semibold text-slate-800 hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:text-white transition-all cursor-pointer"
                    >
                      Save as draft
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={loading || packageMissing}
                    aria-describedby={packageMissing ? packageReasonId : undefined}
                    onClick={() => void handleComplete(saveTarget)}
                    className="pill-lg bg-[var(--brand-teal-deep)] font-semibold text-white shadow-md hover:bg-[var(--brand-teal-hover)] disabled:opacity-50 dark:bg-emerald-700 dark:text-white dark:border dark:border-emerald-500/50 dark:shadow-[0_0_15px_rgba(16,185,129,0.35)] dark:hover:bg-emerald-800 transition-all cursor-pointer"
                  >
                    {loading ? (edit ? "Saving…" : "Sending…") : saveLabel}
                  </button>
                </>
              )}
            </div>
          </div>
          {/* Shown on every step, because an edit can be saved from any of them. */}
          {error && currentStep !== 6 && (
            <p role="alert" className="mt-4 rounded-2xl border border-rose-300/40 bg-rose-100/70 dark:bg-rose-950/40 dark:border-rose-500/30 dark:text-rose-200 p-3 text-xs text-rose-800">
              {error}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
