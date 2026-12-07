"use client";

import { multiFactor, TotpMultiFactorGenerator, type MultiFactorInfo, type TotpSecret, type User } from "firebase/auth";
import { useEffect, useMemo, useState } from "react";

import { getFirebaseAuthErrorMessage } from "@/lib/auth";
import { encodeQr } from "@/lib/qr";

/*
  Two-step sign-in set-up (console design part 3, tracker 1.4): an
  authenticator app (Google Authenticator, Microsoft Authenticator, 1Password,
  …) through Firebase's TOTP second factor. Shared by /console/security and
  /auth/two-step (admins and moderators). Everything happens in the browser
  with Firebase; the server never sees the secret.
*/

const ISSUER = "Dynasty Estates";

const STYLE = {
  console: {
    box: "rounded-2xl border border-white/10 bg-white/[0.03] p-4",
    muted: "text-[var(--ink-subtle)]",
    strong: "text-[var(--ink)]",
    good: "text-[var(--aurora-good)]",
    bad: "border-[rgba(255,122,138,0.3)] bg-[rgba(255,122,138,0.07)] text-rose-200",
    input:
      "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none",
    primary: "aurora-grad-fill text-white shadow-[0_8px_24px_-10px_var(--aurora-glow)] hover:brightness-110",
    secondary: "border border-white/12 bg-white/[0.05] text-[var(--ink)] hover:bg-white/[0.09]",
    danger: "border border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20",
  },
  site: {
    box: "rounded-2xl border border-slate-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/[0.03]",
    muted: "text-slate-600 dark:text-slate-400",
    strong: "text-slate-900 dark:text-white",
    good: "text-emerald-700 dark:text-emerald-400",
    bad: "border-red-200 bg-red-50 text-red-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300",
    input:
      "w-full rounded-control border border-slate-200 bg-[#f6f8f8] px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:focus:border-emerald-500",
    primary: "bg-[#0f172a] text-white hover:bg-slate-800 dark:bg-emerald-700 dark:hover:bg-emerald-800",
    secondary: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white",
    danger: "border border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200",
  },
} as const;

const button = "inline-flex min-h-9 cursor-pointer items-center justify-center rounded-xl px-4 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50";

function QrCode({ text, label }: { text: string; label: string }) {
  const modules = useMemo(() => encodeQr(text), [text]);
  const n = modules.length + 8; // 4-module quiet zone each side
  let d = "";
  modules.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x + 4} ${y + 4}h1v1h-1z`)));
  return (
    <svg viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} className="h-48 w-48 rounded-lg" shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

export function TwoStepSetup({ user, variant = "site", onChanged }: { user: User; variant?: "site" | "console"; onChanged?: () => void }) {
  const s = STYLE[variant];
  const [factors, setFactors] = useState<MultiFactorInfo[]>(() => multiFactor(user).enrolledFactors);
  const [sessionHasIt, setSessionHasIt] = useState<boolean | null>(null);
  const [secret, setSecret] = useState<TotpSecret | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("Authenticator app");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void user.getIdTokenResult().then((r) => live && setSessionHasIt(Boolean(r.signInSecondFactor)));
    return () => {
      live = false;
    };
  }, [user, factors]);

  const qrUrl = useMemo(() => (secret ? secret.generateQrCodeUrl(user.email ?? user.uid, ISSUER) : null), [secret, user]);
  const totp = factors.filter((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setDone("");
    try {
      await task();
    } catch (err) {
      setError(getFirebaseAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const start = () =>
    run(async () => {
      if (!user.email) throw new Error("Two-step sign-in needs an account with an e-mail address.");
      const session = await multiFactor(user).getSession();
      setSecret(await TotpMultiFactorGenerator.generateSecret(session));
      setCode("");
    });

  const confirm = () =>
    run(async () => {
      if (!secret) return;
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, code.replace(/\s/g, ""));
      await multiFactor(user).enroll(assertion, name.trim() || "Authenticator app");
      setSecret(null);
      setFactors([...multiFactor(user).enrolledFactors]);
      setDone("Two-step sign-in is on. From now on, signing in asks for a code from your app.");
      onChanged?.();
    });

  const remove = (factor: MultiFactorInfo) =>
    run(async () => {
      await multiFactor(user).unenroll(factor);
      setRemoving(null);
      setFactors([...multiFactor(user).enrolledFactors]);
      setDone("Removed. You may be asked to sign in again.");
      onChanged?.();
    });

  return (
    <div className="grid gap-4 text-sm">
      {error ? <p className={`rounded-xl border px-3 py-2 text-xs ${s.bad}`} role="alert">{error}</p> : null}
      {done ? <p className={`text-xs ${s.good}`}>{done}</p> : null}

      {totp.length ? (
        <ul className="grid gap-2">
          {totp.map((f) => (
            <li key={f.uid} className={`${s.box} flex flex-wrap items-center justify-between gap-3`}>
              <div>
                <p className={`text-sm font-semibold ${s.strong}`}>{f.displayName || "Authenticator app"}</p>
                <p className={`text-xs ${s.muted}`}>Added {new Date(f.enrollmentTime).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })}</p>
              </div>
              {removing === f.uid ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`text-xs ${s.muted}`}>Turn off two-step for your account?</span>
                  <button type="button" className={`${button} ${s.danger}`} disabled={busy} onClick={() => void remove(f)}>
                    Remove
                  </button>
                  <button type="button" className={`${button} ${s.secondary}`} disabled={busy} onClick={() => setRemoving(null)}>
                    Keep
                  </button>
                </span>
              ) : (
                <button type="button" className={`${button} ${s.secondary}`} onClick={() => setRemoving(f.uid)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {totp.length ? (
        <p className={`text-xs ${sessionHasIt ? s.good : s.muted}`}>
          {sessionHasIt === null
            ? ""
            : sessionHasIt
              ? "This session signed in with your code."
              : "This session started before two-step was set up. Sign out and sign in again with your code where two-step is required."}
        </p>
      ) : secret && qrUrl ? (
        <div className={`${s.box} grid gap-4 sm:grid-cols-[auto_1fr]`}>
          <div className="justify-self-center">
            <QrCode text={qrUrl} label="QR code for your authenticator app" />
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${s.strong}`}>1. Scan this with your authenticator app</p>
            <p className={`mt-1 text-xs leading-relaxed ${s.muted}`}>
              Or choose &ldquo;enter a setup key&rdquo; in the app and type this key (time-based):
            </p>
            <code className={`mt-2 block break-all font-mono text-[13px] tracking-wider ${s.strong}`}>{secret.secretKey.replace(/(.{4})/g, "$1 ").trim()}</code>
            <label htmlFor="totp-enrol-code" className={`mt-4 block text-sm font-semibold ${s.strong}`}>
              2. Enter the 6-digit code it shows
            </label>
            <input
              id="totp-enrol-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className={`${s.input} mt-1.5 max-w-[12rem] tracking-[0.3em] placeholder:tracking-normal`}
            />
            <label htmlFor="totp-enrol-name" className={`mt-3 block text-xs ${s.muted}`}>
              Name it (so you know which app it is)
            </label>
            <input id="totp-enrol-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={`${s.input} mt-1 max-w-[16rem]`} />
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={`${button} ${s.primary}`} disabled={busy || code.replace(/\s/g, "").length !== 6} onClick={() => void confirm()}>
                {busy ? "Checking…" : "Turn on two-step"}
              </button>
              <button type="button" className={`${button} ${s.secondary}`} disabled={busy} onClick={() => setSecret(null)}>
                Cancel
              </button>
            </div>
            <p className={`mt-3 text-xs ${s.muted}`}>The key is shown once. Do not share it or screenshot it.</p>
          </div>
        </div>
      ) : (
        <div className={s.box}>
          <p className={`text-sm font-semibold ${s.strong}`}>Two-step sign-in is not set up</p>
          <p className={`mt-1 text-xs leading-relaxed ${s.muted}`}>
            After your password (or Google), signing in will also ask for a 6-digit code from an authenticator app on your phone, such as
            Google Authenticator, Microsoft Authenticator or 1Password. Someone who learns your password still cannot get in.
          </p>
          <button type="button" className={`${button} ${s.primary} mt-3`} disabled={busy} onClick={() => void start()}>
            {busy ? "Starting…" : "Set up an authenticator app"}
          </button>
        </div>
      )}
    </div>
  );
}
