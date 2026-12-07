"use client";

import GoogleLogo from "@/components/google-logo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import type { ConfirmationResult, RecaptchaVerifier } from "firebase/auth";
import BrandLogo from "@/components/brand-logo";
import { usePlatformStatus } from "@/components/platform-status";
import { authHref } from "@/lib/return-path";
import { readNextPath, useNextPath } from "@/lib/use-return-path";

import {
  completeTwoStepSignIn,
  confirmPhoneSignIn,
  createPhoneRecaptcha,
  getFirebaseAuthErrorMessage,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  startPhoneSignIn,
  TwoStepRequiredError,
} from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  // The page that sent them here (?next=, S1-7). Only paths on this site.
  const next = useNextPath();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  const [chosenMode, setMode] = useState<"email" | "phone">("email");
  // The developer console can switch phone sign-in off (/console/flags).
  const phoneOn = usePlatformStatus().flags.phoneSignIn !== false;
  const mode = phoneOn ? chosenMode : "email";
  const [phone, setPhone] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  // Set when the account has two-step sign-in: the first step passed and the
  // page now asks for the authenticator app's code.
  const [twoStep, setTwoStep] = useState<TwoStepRequiredError | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  // A spent verifier cannot be reused, so drop it between attempts.
  function resetRecaptcha() {
    try {
      recaptchaRef.current?.clear();
    } catch {
      // Widget may already be gone.
    }
    recaptchaRef.current = null;
  }

  async function handleSendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      resetRecaptcha();
      recaptchaRef.current = createPhoneRecaptcha("phone-recaptcha");
      const result = await startPhoneSignIn(phone, recaptchaRef.current);
      setConfirmation(result);
      setNotice(`Verification code sent to ${phone}.`);
    } catch (submitError) {
      resetRecaptcha();
      setError(getFirebaseAuthErrorMessage(submitError));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmation) return;
    setError("");
    setLoading(true);

    try {
      await confirmPhoneSignIn(confirmation, smsCode);
      resetRecaptcha();
      router.push(readNextPath() ?? "/");
      router.refresh();
    } catch (submitError) {
      setError(getFirebaseAuthErrorMessage(submitError));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setError("");
    setLoading(true);

    try {
      await signInWithGoogle();
      router.push(readNextPath() ?? "/");
      router.refresh();
    } catch (submitError) {
      if (submitError instanceof TwoStepRequiredError) {
        setTwoStep(submitError);
        return;
      }
      setError(getFirebaseAuthErrorMessage(submitError));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await signInWithEmail(email, password);
      const targetPath =
        result && typeof result === "object" && "initialPath" in result && typeof result.initialPath === "string"
          ? result.initialPath
          : "/";
      // Back to the page they came from; otherwise their role's home page.
      router.push(readNextPath() ?? targetPath);
      router.refresh();
    } catch (submitError) {
      if (submitError instanceof TwoStepRequiredError) {
        setTwoStep(submitError);
        return;
      }
      setError(getFirebaseAuthErrorMessage(submitError));
    } finally {
      setLoading(false);
    }
  }

  async function handleTwoStepCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!twoStep) return;
    setError("");
    setLoading(true);
    try {
      const result = await completeTwoStepSignIn(twoStep, totpCode);
      // E-mail sign-in returns the role's home page; Google returns the user.
      const initialPath =
        result && typeof result === "object" && "initialPath" in result && typeof result.initialPath === "string" ? result.initialPath : "/";
      router.push(readNextPath() ?? initialPath);
      router.refresh();
    } catch (submitError) {
      setError(getFirebaseAuthErrorMessage(submitError));
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset() {
    if (!email) {
      setError("Enter your e-mail address first.");
      return;
    }

    setError("");
    setNotice("");
    setResetLoading(true);

    try {
      await sendPasswordReset(email);
      setNotice("Password reset e-mail sent. Check your inbox.");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Unable to send the reset e-mail.");
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#dfeaf0] dark:bg-[var(--background)] px-4 py-5 text-slate-900 md:px-6 lg:px-8 dark:text-white">
      <div className="mx-auto flex min-h-[calc(100vh-40px)] max-w-[1400px] items-center justify-center">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-panel border border-white/45 bg-white/45 shadow-[0_20px_45px_rgba(15,23,42,0.08)] backdrop-blur-xl lg:grid-cols-[1.1fr_0.9fr] dark:bg-surface-panel/90 dark:border-white/10 dark:shadow-[0_25px_60px_rgba(0,0,0,0.6)]">
          <div className="relative hidden min-h-[640px] bg-[linear-gradient(160deg,rgba(15,23,42,0.9),rgba(26,56,68,0.82))] p-8 text-white lg:flex lg:flex-col lg:justify-between dark:bg-[linear-gradient(160deg,#060d0e,#0c2327)]">
            {/* The real mark, light-on-dark: this panel is dark in both themes. */}
            <BrandLogo onDark showOnMobile />

            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-emerald-200 dark:text-emerald-400">Your account</p>
              <h1 className="mt-4 max-w-md text-4xl font-semibold leading-tight tracking-[-0.06em]">
                Find homes that fit the way you live.
              </h1>
            </div>

            {/* A "Recommended for you · R 8.9M · Morningside · 4.8 match" card
                sat here: a made-up home shown to someone not yet signed in. */}
            <p className="text-sm text-slate-300">Your saved homes, collections and enquiries in one place.</p>
          </div>

          <div className="p-6 md:p-8 lg:p-10">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-slate-600 dark:text-slate-400">Welcome back</p>
                <h2 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-slate-900 dark:text-white">Sign in</h2>
              </div>
              <Link href="/" className="text-sm text-slate-600 hover:text-slate-900 transition-colors dark:text-slate-300 dark:hover:text-emerald-400">Back home</Link>
            </div>

            {twoStep ? (
              <form onSubmit={handleTwoStepCode} className="space-y-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">Two-step sign-in</p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Open your authenticator app and enter the 6-digit code for Dynasty Estates.
                  </p>
                </div>
                <div>
                  <label htmlFor="totp-code" className="mb-2 block text-xs font-medium uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">
                    Code
                  </label>
                  <input
                    id="totp-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9 ]{6,7}"
                    maxLength={7}
                    autoFocus
                    value={totpCode}
                    onChange={(event) => setTotpCode(event.target.value)}
                    placeholder="123456"
                    required
                    className="w-full rounded-control border border-slate-200 bg-[#f6f8f8] px-4 py-3 text-sm tracking-[0.3em] text-slate-800 placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                  />
                </div>

                {error ? (
                  <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
                ) : null}

                <button
                  type="submit"
                  disabled={loading}
                  className="pill-lg w-full bg-[#0f172a] text-sm font-semibold text-white shadow-lg shadow-slate-900/15 hover:bg-slate-800 transition-all disabled:cursor-not-allowed disabled:opacity-70 dark:bg-emerald-700 dark:hover:bg-emerald-800 dark:shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                >
                  {loading ? "Checking..." : "Sign in"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTwoStep(null);
                    setTotpCode("");
                    setError("");
                  }}
                  className="w-full text-center text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-emerald-400"
                >
                  Start again
                </button>
                <p className="text-xs text-slate-600 dark:text-slate-400">Lost your phone? Ask a Dynasty Estates developer to remove two-step from your account.</p>
              </form>
            ) : (
            <>
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="pill-lg w-full gap-2 border border-slate-300 bg-white/80 sm:text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-70 hover:bg-white transition-all cursor-pointer dark:bg-surface-ink/60 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:border-white/20"
              >
                <GoogleLogo />
                Continue with Google
              </button>

              {/* "Continue with Apple" stood here with no click handler: Apple sign-in
                  is not configured on the Firebase project. Add it back with the
                  provider, not before. */}
            </div>

            <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-[0.2em] text-slate-600 dark:text-slate-400">
              <div className="h-px flex-1 bg-slate-300 dark:bg-white/10" />
              {mode === "email" ? "or with e-mail & password" : "or with your phone"}
              <div className="h-px flex-1 bg-slate-300 dark:bg-white/10" />
            </div>

            <div className={`mb-4 grid grid-cols-2 gap-1 rounded-full bg-slate-200/70 p-1 dark:bg-surface-ink/80 dark:border dark:border-white/10 ${phoneOn ? "" : "hidden"}`}>
              {(["email", "phone"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setError("");
                    setNotice("");
                  }}
                  className={`pill font-semibold transition-all cursor-pointer ${ mode === m ? "bg-white text-slate-900 shadow-sm dark:bg-emerald-700 dark:text-white dark:shadow-[0_0_12px_rgba(16,185,129,0.35)]" : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white" }`}
                >
                  {m === "email" ? "Email" : "Phone"}
                </button>
              ))}
            </div>

            {/* Invisible reCAPTCHA host for phone sign-in */}
            <div id="phone-recaptcha" />

            {mode === "phone" ? (
              confirmation ? (
                <form onSubmit={handleVerifyCode} className="space-y-4">
                  <div>
                    <label htmlFor="sms-code" className="mb-2 block text-xs font-medium uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">
                      Verification code
                    </label>
                    <input
                      id="sms-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={smsCode}
                      onChange={(event) => setSmsCode(event.target.value)}
                      placeholder="123456"
                      required
                      className="w-full rounded-control border border-slate-200 bg-[#f6f8f8] px-4 py-3 text-sm tracking-[0.3em] text-slate-800 placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                    />
                  </div>

                  {error ? (
                    <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
                  ) : null}
                  {notice ? (
                    <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</p>
                  ) : null}

                  <button
                    type="submit"
                    disabled={loading}
                    className="pill-lg w-full bg-[#0f172a] text-sm font-semibold text-white shadow-lg shadow-slate-900/15 hover:bg-slate-800 transition-all disabled:cursor-not-allowed disabled:opacity-70 dark:bg-emerald-700 dark:hover:bg-emerald-800 dark:shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                  >
                    {loading ? "Verifying..." : "Verify & sign in"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmation(null);
                      setSmsCode("");
                      setNotice("");
                      setError("");
                    }}
                    className="w-full text-center text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-emerald-400"
                  >
                    Use a different number
                  </button>
                </form>
              ) : (
                <form onSubmit={handleSendCode} className="space-y-4">
                  <div>
                    <label htmlFor="phone" className="mb-2 block text-xs font-medium uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">
                      Phone number
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="082 123 4567"
                      required
                      className="w-full rounded-control border border-slate-200 bg-[#f6f8f8] px-4 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                    />
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                      South African numbers may be entered as 082…; others need a country code.
                    </p>
                  </div>

                  {error ? (
                    <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
                  ) : null}

                  <button
                    type="submit"
                    disabled={loading}
                    className="pill-lg w-full bg-[#0f172a] text-sm font-semibold text-white shadow-lg shadow-slate-900/15 hover:bg-slate-800 transition-all disabled:cursor-not-allowed disabled:opacity-70 dark:bg-emerald-700 dark:hover:bg-emerald-800 dark:shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                  >
                    {loading ? "Sending code..." : "Send verification code"}
                  </button>
                </form>
              )
            ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-2 block text-xs font-medium uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">
                  E-mail
                </label>
                <input
                  id="email"
                  type="email"
                  // Without this, password managers and iOS/Android autofill do
                  // not reliably offer saved credentials — costly on a phone,
                  // where typing an address is the slowest thing on the screen.
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                  className="w-full rounded-control border border-slate-200 bg-[#f6f8f8] px-4 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-2 block text-xs font-medium uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  // "current-password" tells a password manager this is a sign-in
                  // rather than a new credential, so it offers the saved one
                  // instead of prompting to generate a replacement.
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full rounded-control border border-slate-200 bg-[#f6f8f8] px-4 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-300">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-300 accent-emerald-500" />
                  Remember me
                </label>
                <button type="button" onClick={() => void handlePasswordReset()} disabled={resetLoading} className="text-slate-700 hover:text-slate-900 disabled:opacity-60 dark:text-slate-300 dark:hover:text-emerald-400">
                  {resetLoading ? "Sending..." : "Forgot password?"}
                </button>
              </div>

              {error ? (
                <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
              ) : null}
              {notice ? (
                <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</p>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="pill-lg w-full bg-[#0f172a] text-sm font-semibold text-white shadow-lg shadow-slate-900/15 hover:bg-slate-800 transition-all disabled:cursor-not-allowed disabled:opacity-70 dark:bg-emerald-700 dark:hover:bg-emerald-800 dark:shadow-[0_0_20px_rgba(16,185,129,0.35)]"
              >
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </form>
            )}
            </>
            )}

            <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-300">
              No account yet? <Link href={authHref(next, "/auth/signup")} className="font-semibold text-slate-900 hover:underline dark:text-emerald-400">Create one</Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
