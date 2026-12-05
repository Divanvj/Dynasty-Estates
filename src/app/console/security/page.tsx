"use client";

import { useState } from "react";

import { TwoStepSetup } from "@/components/two-step-setup";

import { ConsoleRequestError, consoleJson, dateTime, useConsole, useConsoleData } from "../_lib/console-client";
import type { SecurityData } from "../_lib/types";
import { Button, ErrorNotice, PageHeader, Panel, Pill, SkeletonRows, StateBadge } from "../_components/ui";

/*
  Two-step sign-in (console design, part 3; tracker 1.4): set up your own
  authenticator app, and require two-step for the console and /admin.
*/

const GROUP: Record<SecurityData["coverage"][number]["group"], string> = { developer: "Developer", admin: "Admin", moderator: "Moderator" };

export default function SecurityPage() {
  const { user } = useConsole();
  const { data, error, loading, refresh } = useConsoleData<SecurityData>("/api/console/security");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<ConsoleRequestError | null>(null);

  const on = data?.setting.requireTwoStep ?? false;
  const missing = data?.coverage.filter((c) => !c.twoStep) ?? [];

  async function toggle(next: boolean) {
    setBusy(true);
    setSaveError(null);
    try {
      await consoleJson(user, "/api/console/security", { method: "PUT", body: JSON.stringify({ requireTwoStep: next }) });
      setAsking(false);
      await refresh();
    } catch (err) {
      setSaveError(err as ConsoleRequestError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Two-step sign-in"
        description="A code from an authenticator app on your phone, asked for after your password or Google. Set it up for your own account here, then require it for everyone who uses the console or /admin."
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Your account" description={user.email ?? undefined}>
          <TwoStepSetup user={user} variant="console" onChanged={() => void refresh()} />
        </Panel>

        <Panel
          title="Require two-step"
          description="While this is on, the console and the /admin pages' server actions only accept a session that signed in with an authenticator code."
          actions={data ? <StateBadge state={on ? "ok" : "warning"} label={on ? "Required" : "Not required"} /> : null}
        >
          {error && !data ? <ErrorNotice error={error} onRetry={refresh} /> : null}
          {saveError ? (
            <div className="mb-3">
              <ErrorNotice error={saveError} />
            </div>
          ) : null}
          {!data ? (
            loading ? <SkeletonRows rows={4} /> : null
          ) : (
            <>
              {data.setting.updatedAt ? (
                <p className="mb-3 text-xs text-[var(--ink-subtle)]">
                  Last changed {dateTime(data.setting.updatedAt)} by {data.setting.updatedBy}.
                </p>
              ) : null}

              <p className="mb-2 text-xs font-medium text-[var(--ink-muted)]">Accounts this applies to</p>
              <ul className="mb-4 divide-y divide-white/[0.05]">
                {data.coverage.map((c) => (
                  <li key={c.uid} className="flex flex-wrap items-center gap-2 py-2 text-xs">
                    <span className="min-w-0 flex-1 break-all text-[var(--ink)]">{c.email ?? c.uid}</span>
                    <Pill>{GROUP[c.group]}</Pill>
                    {c.twoStep ? <Pill tone="good">Two-step on</Pill> : <Pill tone="warn">Not set up</Pill>}
                  </li>
                ))}
              </ul>

              {asking ? (
                <div className="rounded-xl border border-[rgba(255,196,107,0.3)] bg-[rgba(255,196,107,0.07)] p-4">
                  <p className="text-xs leading-relaxed text-[var(--ink)]">
                    {on
                      ? "Stop requiring two-step? Anyone with a password alone gets back into the console and /admin."
                      : missing.length
                        ? `Require two-step now? ${missing.length} account${missing.length === 1 ? "" : "s"} above ${missing.length === 1 ? "has" : "have"} not set it up: ${missing.length === 1 ? "it" : "they"} can sign in but cannot use the console or /admin until ${missing.length === 1 ? "it does" : "they do"} (developers at /console/security, admins and moderators at /auth/two-step). Anyone signed in without a code now has to sign in again with one.`
                        : "Require two-step now? Anyone signed in without a code now has to sign in again with one."}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button variant={on ? "danger" : "primary"} loading={busy} onClick={() => void toggle(!on)}>
                      {on ? "Stop requiring it" : "Require two-step"}
                    </Button>
                    <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : on ? (
                <Button variant="danger" onClick={() => setAsking(true)}>
                  Stop requiring two-step
                </Button>
              ) : (
                <>
                  <Button variant="primary" onClick={() => setAsking(true)} disabled={!data.you.secondFactor}>
                    Require two-step
                  </Button>
                  {!data.you.secondFactor ? (
                    <p className="mt-2 text-xs text-[var(--ink-subtle)]">
                      Set up your own authenticator app first, then sign out and sign in with your code. Two-step can only be required from a
                      session that used it, so you cannot lock yourself out by mistake.
                    </p>
                  ) : null}
                </>
              )}

              <p className="mt-4 text-[11px] leading-relaxed text-[var(--ink-subtle)]">
                Locked out (every developer lost their phone)? With the service-account key:{" "}
                <code className="font-mono text-[var(--ink-muted)]">node scripts/two-step-off.mjs --key &lt;key.json&gt;</code> turns this off, and{" "}
                <code className="font-mono text-[var(--ink-muted)]">--remove &lt;email&gt;</code> removes one account&apos;s app. A developer can also
                remove another account&apos;s app from Users.
              </p>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
