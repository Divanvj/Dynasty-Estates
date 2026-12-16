"use client";

import { useEffect, useId, useState } from "react";

import { AgeChip, errorBoxClass, panelClass, primaryButtonClass } from "@/components/dashboard-ui";
import { inputClass, labelClass } from "@/components/practitioner-profile";
import { accountApi } from "@/lib/account-api";
import { phoneFieldError } from "@/lib/agent-phone";

/**
 * The agent chooses whether buyers can call or WhatsApp them (tracker 2.2),
 * on /agent/profile. The number is saved by PUT /api/account/phone, which
 * checks it and that the agent is verified; listings and the agent's page in
 * the directory show it only while it is on. The certificate record's phone
 * stays private: it only fills the field the first time, for the agent to keep
 * or change.
 */

type Settings = {
  phone: string;
  showPhone: boolean;
  whatsapp: boolean;
  visible: boolean;
  note: string | null;
  certificatePhone: string;
};

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; settings: Settings };

export function AgentPhoneSettings({ uid }: { uid: string | null | undefined }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [phone, setPhone] = useState("");
  const [show, setShow] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const ids = { phone: useId(), show: useId() };

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    accountApi<Settings>("/api/account/phone")
      .then((settings) => {
        if (cancelled) return;
        setLoad({ state: "ready", settings });
        setPhone(settings.phone || settings.certificatePhone);
        setPrefilled(!settings.phone && Boolean(settings.certificatePhone));
        setShow(settings.showPhone);
      })
      .catch((error) => {
        console.error("Could not load the phone setting:", error);
        if (!cancelled) setLoad({ state: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const message = show || phone.trim() ? phoneFieldError(phone) : "";
    setFieldError(message);
    setSaved(false);
    if (message) {
      document.getElementById(ids.phone)?.focus();
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const settings = await accountApi<Settings>("/api/account/phone", { method: "PUT", body: { phone, showPhone: show } });
      setLoad({ state: "ready", settings });
      setPhone(settings.phone);
      setShow(settings.showPhone);
      setPrefilled(false);
      setSaved(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Your phone setting wasn't saved. Try again in a moment.");
    } finally {
      setSaving(false);
    }
  }

  if (!uid) return null;

  return (
    <section id="phone" aria-labelledby="phone-heading" className={`mt-6 scroll-mt-24 ${panelClass}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="phone-heading" className="text-lg font-semibold text-slate-900 dark:text-white">Phone for buyers</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-700 dark:text-slate-300">
            Choose whether buyers can call or WhatsApp you from your listings and your page in the agent directory. The phone
            number on your certificate record stays private unless you add it here.
          </p>
        </div>
        {load.state === "ready" ? <AgeChip label={load.settings.visible ? "Shown to buyers" : "Not shown"} tone={load.settings.visible ? "good" : "neutral"} /> : null}
      </div>

      {load.state === "loading" ? (
        <p role="status" className="mt-4 text-sm text-slate-600 dark:text-slate-300">Loading your phone setting…</p>
      ) : load.state === "error" ? (
        <p role="alert" className={`mt-4 ${errorBoxClass}`}>Your phone setting couldn&rsquo;t be loaded. Check your connection and refresh the page.</p>
      ) : (
        <form noValidate onSubmit={save} className="mt-5 grid max-w-xl gap-4">
          <div>
            <label htmlFor={ids.phone} className={labelClass}>Phone number</label>
            <input
              id={ids.phone}
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              maxLength={40}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setPrefilled(false);
                setSaved(false);
                if (fieldError) setFieldError("");
              }}
              onBlur={(e) => setFieldError(show || e.target.value.trim() ? phoneFieldError(e.target.value) : "")}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={`${ids.phone}-hint${fieldError ? ` ${ids.phone}-error` : ""}`}
              className={inputClass}
            />
            <p id={`${ids.phone}-hint`} className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {prefilled ? "Filled in from your certificate record. Change it if buyers should use another number. " : ""}
              A South African mobile or landline, such as 082 123 4567. WhatsApp shows for a mobile number only.
            </p>
            {fieldError ? <p id={`${ids.phone}-error`} className="mt-1 text-sm text-rose-700 dark:text-rose-300">{fieldError}</p> : null}
          </div>

          <label htmlFor={ids.show} className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-slate-800 dark:text-slate-200">
            <input
              id={ids.show}
              type="checkbox"
              checked={show}
              onChange={(e) => {
                setShow(e.target.checked);
                setSaved(false);
              }}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--dash-hero-solid)]"
            />
            <span>
              Show this number to buyers
              <span className="block text-slate-600 dark:text-slate-400">
                Call and WhatsApp buttons appear on your listings and your agent page. Turn it off at any time.
              </span>
            </span>
          </label>

          <p role="status" className="text-sm text-slate-700 dark:text-slate-300">
            {saved ? "Saved. " : ""}
            {load.settings.visible
              ? `Buyers can call you on ${load.settings.phone}${load.settings.whatsapp ? " or WhatsApp you" : ""}.`
              : load.settings.note ?? "Buyers reach you through enquiries only."}
          </p>

          {saveError ? <p role="alert" className={errorBoxClass}>{saveError}</p> : null}
          <div>
            <button type="submit" disabled={saving} className={primaryButtonClass}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
