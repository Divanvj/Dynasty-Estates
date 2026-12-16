"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

import { CheckIcon, XMarkIcon } from "@/components/icons";
import { accountApi } from "@/lib/account-api";
import { auth } from "@/lib/firebase";
import { useAuthHref } from "@/lib/use-return-path";

/**
 * "Send a message" to an agent in the directory (tracker 2.2). The message
 * lands in the agent's enquiries and they are e-mailed (POST
 * /api/agents/enquiry). It used to be saved with no owner, so no agent saw it.
 */
export function AgentEnquiry({
  slug,
  name,
  agency,
  area,
  className,
}: {
  slug: string;
  name: string;
  agency: string | null;
  /** Their main area, for the message's placeholder. */
  area?: string;
  className: string;
}) {
  const signInHref = useAuthHref();
  const titleId = useId();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstName = name.split(" ")[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
    setSent(false);
    setError(null);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!auth?.currentUser) {
      setError("Sign in to send a message to an agent.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await accountApi("/api/agents/enquiry", { method: "POST", body: { slug, notes: message } });
      setSent(true);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your message couldn't be sent. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Send a message
      </button>
      {open
        ? createPortal(
            <div role="presentation" className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={close}>
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="w-full max-w-md rounded-3xl border border-white/80 bg-white/95 p-6 text-slate-900 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-surface-panel dark:text-white dark:shadow-[0_25px_60px_rgba(0,0,0,0.6)]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-white/10">
                  <div>
                    <h2 id={titleId} className="text-base font-bold text-slate-950 dark:text-white">
                      Message {name}
                    </h2>
                    {agency ? <p className="text-xs text-slate-600 dark:text-slate-400">{agency}</p> : null}
                  </div>
                  <button
                    type="button"
                    onClick={close}
                    aria-label="Close"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border dark:border-white/10 dark:bg-surface-ink/80 dark:text-slate-300 dark:hover:bg-surface-panel dark:hover:text-white"
                  >
                    <XMarkIcon className="h-4 w-4" />
                  </button>
                </div>

                {sent ? (
                  <div role="status" className="py-6 text-center">
                    <CheckIcon className="mx-auto h-8 w-8 text-emerald-600 dark:text-emerald-400" />
                    <p className="mt-2 text-sm font-bold text-emerald-800 dark:text-emerald-400">Message sent</p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {firstName} has it in their enquiries and gets an e-mail. You can follow it under{" "}
                      <Link href="/inquiries" className="font-semibold underline">
                        My enquiries
                      </Link>
                      .
                    </p>
                  </div>
                ) : (
                  <form onSubmit={send} className="mt-4 space-y-3 text-sm">
                    <div>
                      <label htmlFor={fieldId} className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Your message
                      </label>
                      <textarea
                        id={fieldId}
                        rows={4}
                        required
                        maxLength={2000}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder={`Hello ${firstName}, I'm looking for a home${area ? ` in ${area}` : ""}…`}
                        className="w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-white/10 dark:bg-surface-ink/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                      />
                    </div>
                    {error ? (
                      <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300">
                        {error}{" "}
                        {!auth?.currentUser ? (
                          <Link href={signInHref} className="font-bold underline">
                            Sign in
                          </Link>
                        ) : null}
                      </p>
                    ) : null}
                    <button
                      type="submit"
                      disabled={sending}
                      className="w-full cursor-pointer rounded-full bg-[var(--brand-teal-deep)] py-2.5 text-sm font-semibold text-white shadow-md hover:bg-[var(--brand-teal-hover)] disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-800"
                    >
                      {sending ? "Sending…" : "Send message"}
                    </button>
                  </form>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
