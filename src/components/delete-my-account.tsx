"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { signOutUser } from "@/lib/auth";
import { authHref } from "@/lib/return-path";
import { useAuthHref } from "@/lib/use-return-path";

/** Where the person comes back to after signing in again. */
const HERE = "/legal/privacy#delete-account";

/**
 * "Delete my account" (tracker 2.5, decision 15): the person deletes their own
 * account through /api/account/delete. They type their e-mail address (or,
 * without one, their account id) and must have signed in within the last five
 * minutes; if not, they are asked to sign in again and come back. The server
 * makes every check; this only explains what happens and asks.
 */
export default function DeleteMyAccount() {
  const { user } = useAuth();
  const router = useRouter();
  const signInHref = useAuthHref();
  const inputId = useId();
  const hintId = useId();

  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [deleted, setDeleted] = useState(false);

  if (deleted) {
    return (
      <div role="status" className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
        <p className="font-semibold text-slate-900 dark:text-white">Your account has been deleted.</p>
        <p>
          Your listings are off the site and your personal details are gone. Thank you for using Dynasty Estates.{" "}
          <Link href="/" className="font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300">
            Back to the home page
          </Link>
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <p className="text-sm text-slate-700 dark:text-slate-300">
        <Link href={signInHref} className="font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300">
          Sign in
        </Link>{" "}
        to delete your account.
      </p>
    );
  }

  const confirmWith = user.email ?? user.uid;
  const what = user.email ? "your e-mail address" : "your account id";

  async function remove() {
    if (!user) return;
    setBusy(true);
    setError(null);
    setNeedsSignIn(false);
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; code?: string } | null;
      if (!response.ok) {
        if (body?.code === "reauth") setNeedsSignIn(true);
        throw new Error(body?.error ?? "Your account couldn't be deleted. Try again in a moment.");
      }
      setDeleted(true);
      // The sign-in account no longer exists; clear what this browser still holds.
      await signOutUser().catch(() => undefined);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Your account couldn't be deleted.");
    } finally {
      setBusy(false);
    }
  }

  async function signInAgain() {
    await signOutUser().catch(() => undefined);
    router.push(authHref(HERE));
  }

  return (
    <div className="space-y-3">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pill-lg border border-rose-300 bg-white font-semibold text-rose-800 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-transparent dark:text-rose-300 dark:hover:bg-rose-950/40"
        >
          Delete my account…
        </button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void remove();
          }}
        >
          <div className="space-y-1">
            <label htmlFor={inputId} className="block text-sm font-semibold text-slate-900 dark:text-white">
              Type {what} to confirm
            </label>
            <p id={hintId} className="text-sm text-slate-600 dark:text-slate-400">
              <span className="font-mono">{confirmWith}</span>
            </p>
            <input
              id={inputId}
              aria-describedby={hintId}
              type={user.email ? "email" : "text"}
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className="w-full max-w-md rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/30 dark:border-white/15 dark:bg-surface-ink/70 dark:text-white"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy || typed.trim().toLowerCase() !== confirmWith.toLowerCase()}
              className="pill-lg bg-rose-700 font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-rose-700 dark:hover:bg-rose-600"
            >
              {busy ? "Deleting your account…" : "Delete my account permanently"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setTyped("");
                setError(null);
                setNeedsSignIn(false);
              }}
              disabled={busy}
              className="pill-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/5"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error ? (
        <div role="alert" className="space-y-2 text-sm text-rose-700 dark:text-rose-300">
          <p>{error}</p>
          {needsSignIn ? (
            <button
              type="button"
              onClick={() => void signInAgain()}
              className="pill-lg bg-emerald-700 font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              Sign in again
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
