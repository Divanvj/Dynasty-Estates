"use client";

import { onAuthStateChanged, type User } from "firebase/auth";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { CheckIcon, XMarkIcon } from "@/components/icons";
import CustomSelect from "@/components/custom-select";
import { formatDate } from "@/lib/formatters";
import { auth } from "@/lib/firebase";
import { createPropertyInquiry, type InquiryKind } from "@/lib/inquiries";
import { useAuthHref } from "@/lib/use-return-path";

export default function PropertyInquiryButton({
  propertyId,
  propertyTitle,
  ownerId,
  kind,
  children,
  className,
}: {
  propertyId: string;
  propertyTitle: string;
  /** The listing's owner. When set, the enquiry reaches their seller portal. */
  ownerId?: string;
  kind: InquiryKind;
  children: React.ReactNode;
  className: string;
}) {
  const [user, setUser] = useState<User | null>(null);
  // Sign-in returns to this listing (S1-7).
  const signInHref = useAuthHref();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [successNotice, setSuccessNotice] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Form State
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split("T")[0];
  });
  const [timeSlot, setTimeSlot] = useState("Morning (09:00 - 12:00)");
  const [buyerStatus, setBuyerStatus] = useState("Pre-approved bond");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        if (currentUser.displayName) setFullName(currentUser.displayName);
        if (currentUser.email) setEmail(currentUser.email);
      }
    });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    // Enquiries are filed under the sender's account (firestore.rules). A
    // signed-out visitor used to be sent through as "guest-…", which the rules
    // refuse, and was then told to check their connection.
    if (!user) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    setLoading(true);
    setSubmitError(null);

    try {
      const summaryText =
        kind === "message"
          ? `Status: ${buyerStatus}.${notes ? ` Notes: ${notes}` : ""}`
          : `Viewing on ${formatDate(date)} (${timeSlot}). Status: ${buyerStatus}.${notes ? ` Notes: ${notes}` : ""}`;

      await createPropertyInquiry({
        userId: user.uid,
        userEmail: email || user.email || "",
        propertyId,
        propertyTitle,
        ownerId,
        contactName: fullName.trim(),
        contactPhone: phone.trim(),
        kind,
        notes: summaryText,
      });

      setSuccessNotice(true);
      setTimeout(() => {
        setSuccessNotice(false);
        setIsOpen(false);
      }, 2500);
    } catch (error) {
      // This used to show the success notice anyway, so a buyer was told their
      // enquiry had been sent when nothing was stored. Report the failure and
      // leave the form filled in so they can retry.
      console.error("Property enquiry failed to save:", error);
      setSubmitError(
        "We could not send your request. Please check your connection and try again, or contact the agent directly.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={className}
      >
        {children}
      </button>

      {/* Interactive Modal */}
      {isOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-white/80 bg-white/95 p-6 shadow-2xl backdrop-blur-2xl text-slate-900 dark:bg-surface-panel dark:border-white/10 dark:shadow-[0_25px_60px_rgba(0,0,0,0.8)] dark:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-200/80 pb-4 dark:border-white/10">
              <div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border dark:border-emerald-500/30 dark:shadow-[0_0_10px_rgba(16,185,129,0.2)]">
                  {kind === "message" ? "Enquiry" : "Viewing request"}
                </span>
                <h3 className="mt-1 text-lg font-bold text-slate-950 dark:text-white">{propertyTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer dark:bg-surface-ink/80 dark:border dark:border-white/10 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:text-white"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            </div>

            {successNotice ? (
              <div className="py-8 text-center">
                <CheckIcon className="h-10 w-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <h4 className="mt-2 text-base font-bold text-emerald-800 dark:text-emerald-400">Request sent</h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {ownerId
                    ? "The person who listed this home can now see your request and will contact you."
                    : "Your request has been recorded against this listing. The agent will be in touch."}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
                {submitError ? (
                  <p
                    role="alert"
                    className="rounded-xl border border-rose-300/80 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    {submitError}
                  </p>
                ) : null}

                {/* Contact Fields */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="inquiry-name" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 dark:text-slate-400">
                      Full name
                    </label>
                    <input
                      id="inquiry-name"
                      type="text"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Johan van der Merwe"
                      className="w-full h-[40px] rounded-xl border border-slate-300/80 bg-white px-3 font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="inquiry-phone" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 dark:text-slate-400">
                      Phone number
                    </label>
                    <input
                      id="inquiry-phone"
                      type="tel"
                      required
                      maxLength={32}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. 082 123 4567"
                      className="w-full h-[40px] rounded-xl border border-slate-300/80 bg-white px-3 font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="inquiry-email" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 dark:text-slate-400">
                    E-mail address
                  </label>
                  <input
                    id="inquiry-email"
                    type="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. johan@example.co.za"
                    className="w-full h-[40px] rounded-xl border border-slate-300/80 bg-white px-3 font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                  />
                </div>

                {/* Viewing Date & Time (if viewing/tour) */}
                {kind !== "message" && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="inquiry-date" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 dark:text-slate-400">
                        Preferred date
                      </label>
                      <input
                        id="inquiry-date"
                        type="date"
                        required
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="w-full h-[40px] rounded-xl border border-slate-300/80 bg-white px-3 font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="inquiry-time" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 dark:text-slate-400">
                        Preferred time slot
                      </label>
                      <CustomSelect
                        id="inquiry-time"
                        value={timeSlot}
                        onChange={(val) => setTimeSlot(val)}
                        options={[
                          "Morning (09:00 - 12:00)",
                          "Afternoon (14:00 - 17:00)",
                          "Late Afternoon (17:00 - 18:30)",
                          "Weekend Slot",
                        ]}
                        className="h-[40px]"
                        buttonClassName="w-full h-full rounded-xl border border-slate-300/80 bg-white px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 flex items-center justify-between dark:border-white/10 dark:bg-surface-ink/60 dark:text-white"
                      />
                    </div>
                  </div>
                )}

                {/* Buyer Qualification Status */}
                <div>
                  <label htmlFor="inquiry-status" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 dark:text-slate-400">
                    Purchasing position
                  </label>
                  <CustomSelect
                    id="inquiry-status"
                    value={buyerStatus}
                    onChange={(val) => setBuyerStatus(val)}
                    options={[
                      "Pre-approved bond (Ready to offer)",
                      "Cash buyer (Proof of funds available)",
                      "Subject to sale of existing property",
                      "Need bond pre-qualification assistance",
                    ]}
                    className="h-[40px]"
                    buttonClassName="w-full h-full rounded-xl border border-slate-300/80 bg-white px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 flex items-center justify-between dark:border-white/10 dark:bg-surface-ink/60 dark:text-white"
                  />
                </div>

                {/* Notes */}
                <div>
                  <label htmlFor="inquiry-notes" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 dark:text-slate-400">
                    Notes or questions
                  </label>
                  <textarea
                    id="inquiry-notes"
                    rows={2}
                    maxLength={1800}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Please confirm inverter battery capacity and body corporate rules for pets."
                    className="w-full rounded-xl border border-slate-300/80 bg-white px-3 py-2 font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                  />
                </div>

                {/* Submit */}
                <div className="pt-2">
                  {ownerId ? (
                    <p className="mb-2.5 text-xs text-slate-600 dark:text-slate-400">
                      Your name, phone number and e-mail go to the person who listed this home.
                    </p>
                  ) : null}
                  {!user ? (
                    <div className="rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-400/30 dark:bg-amber-950/40 dark:text-amber-100">
                      <p className="font-semibold">Sign in to send this request.</p>
                      <p className="mt-1">You need a free Dynasty Estates account so the seller can reply. We&apos;ll bring you back to this listing.</p>
                      <a
                        href={signInHref}
                        className="mt-2.5 inline-flex w-full items-center justify-center rounded-full bg-[var(--brand-teal-deep)] py-3 font-bold text-white hover:bg-[var(--brand-teal-hover)] dark:bg-emerald-700 dark:hover:bg-emerald-800"
                      >
                        Sign in or create an account
                      </a>
                    </div>
                  ) : (
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-full bg-[var(--brand-teal-deep)] py-3 text-xs font-bold text-white shadow-lg hover:bg-[var(--brand-teal-hover)] transition-all cursor-pointer disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-800 dark:shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                  >
                    {loading ? "Sending…" : kind === "message" ? "Send message" : "Request the viewing"}
                  </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
