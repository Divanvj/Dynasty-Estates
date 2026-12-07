"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { confirmationMatches, deletionRefusal } from "@/lib/account-deletion";
import { INVITE_ROLES, INVITE_ROLE_LABEL, type InviteRole } from "@/lib/console-users";
import { agentPlans } from "@/lib/pricing";

import { ConsoleRequestError, consoleJson, useConsole } from "../_lib/console-client";
import { CloseIcon } from "../_components/console-icons";
import { Button, ErrorNotice, Facts, Panel, Pill, Skeleton, cx } from "../_components/ui";

/*
  Console part 4b: one account, with its activity and the controls that
  change it. The row actions in the table (role, sign out, disable, reset
  password, two-step) stay where they are.
*/

type Detail = {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  role: string | null;
  providers: string[];
  listings: { total: number; byStatus: Record<string, number>; recent: Array<{ id: string; title: string; status: string; slug: string | null }> };
  enquiriesSent: number;
  enquiriesReceived: number;
  applicationsSent: number;
  applicationsReceived: number;
  support: number;
  savedSearches: number;
  practitioner: { status: string; agency: string | null } | null;
  plan: { kind: string; planId?: string; name?: string; limit?: number | null; scope?: string; live?: number | null } | null;
};

const field =
  "min-h-9 rounded-lg border border-white/10 bg-black/30 px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-white/[0.06] px-5 py-4">
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-subtle)]">{title}</h3>
      {children}
    </section>
  );
}

export function UserDrawer({ uid, onClose, onChanged, onDeleted }: { uid: string; onClose: () => void; onChanged: () => void; onDeleted?: (note: string) => void }) {
  const { user, caller } = useConsole();
  const [d, setD] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState<ConsoleRequestError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [planId, setPlanId] = useState("discovery");
  const [custom, setCustom] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const self = uid === caller.uid;

  const load = useCallback(async () => {
    try {
      const body = await consoleJson<Detail>(user, `/api/console/users?uid=${encodeURIComponent(uid)}`);
      setD(body);
      setName(body.displayName ?? "");
      setPlanId(body.plan?.kind === "plan" && body.plan.scope === "own" ? (body.plan.planId ?? "discovery") : "discovery");
      setLoadError(null);
    } catch (err) {
      setLoadError(err as ConsoleRequestError);
    }
  }, [user, uid]);

  useEffect(() => {
    // Loading when the drawer opens is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function act(label: string, payload: Record<string, unknown>) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const body = await consoleJson<{ note?: string }>(user, "/api/console/users", { method: "PATCH", body: JSON.stringify({ uid, ...payload }) });
      setNotice(body.note ?? "Saved.");
      await load();
      onChanged();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const body = await consoleJson<{ note: string }>(user, "/api/console/users", { method: "PATCH", body: JSON.stringify({ uid, action: "deleteAccount", confirm: confirmText }) });
      onChanged();
      onDeleted?.(body.note);
      onClose();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setDeleting(false);
    }
  }

  const isAgent = d?.practitioner?.status === "verified";
  const refusal = d ? deletionRefusal({ uid, role: d.role, developer: d.role === "developer" }, caller.uid) : null;
  const confirmed = d ? confirmationMatches(confirmText, { email: d.email, uid }) : false;
  const chosen = agentPlans.find((p) => p.id === planId);

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Account details">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/55" onClick={onClose} />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col border-l border-white/[0.08] bg-[rgba(9,12,26,0.97)] shadow-2xl backdrop-blur-xl">
        <header className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand)]">Account</p>
            <h2 className="font-display mt-1 break-all text-lg text-[var(--ink)]">{d?.email ?? (d ? "No e-mail" : "Loading…")}</h2>
            {d ? (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-subtle)]">
                <Pill tone="brand">{d.role ?? "buyer"}</Pill>
                {d.emailVerified ? <Pill tone="good">E-mail confirmed</Pill> : d.email ? <Pill tone="warn">E-mail not confirmed</Pill> : null}
                {self ? <Pill>you</Pill> : null}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-xl text-[var(--ink-subtle)] hover:bg-white/[0.06]">
            <CloseIcon className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto pb-6">
          {loadError ? (
            <div className="px-5">
              <ErrorNotice error={loadError} />
            </div>
          ) : !d ? (
            <div className="space-y-3 px-5">
              <Skeleton className="h-24" />
              <Skeleton className="h-40" />
            </div>
          ) : (
            <>
              {error ? (
                <div className="px-5 pb-3">
                  <ErrorNotice error={error} />
                </div>
              ) : null}
              {notice ? <p role="status" className="mx-5 mb-3 rounded-lg border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-3 py-2 text-xs text-[var(--aurora-good)]">{notice}</p> : null}

              <Section title="Activity">
                <Facts
                  rows={[
                    ["Listings", d.listings.total ? Object.entries(d.listings.byStatus).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ") : "None"],
                    ["Enquiries sent", String(d.enquiriesSent)],
                    ["Enquiries received", String(d.enquiriesReceived)],
                    ["Applications sent", String(d.applicationsSent)],
                    ["Applications received", String(d.applicationsReceived)],
                    ["Support requests", String(d.support)],
                    ["Saved searches", String(d.savedSearches)],
                    ["Agent registration", d.practitioner ? `${d.practitioner.status}${d.practitioner.agency ? ` · ${d.practitioner.agency}` : ""}` : "None"],
                  ]}
                />
                {d.listings.recent.length ? (
                  <ul className="mt-3 space-y-1 text-xs">
                    {d.listings.recent.map((l) => (
                      <li key={l.id} className="flex justify-between gap-3">
                        {l.slug ? (
                          <Link href={`/property/${l.slug}`} className="truncate text-[var(--brand)] hover:underline">
                            {l.title}
                          </Link>
                        ) : (
                          <span className="truncate text-[var(--ink)]">{l.title}</span>
                        )}
                        <span className="shrink-0 text-[var(--ink-subtle)]">{l.status}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Section>

              <Section title="Name">
                <div className="flex flex-wrap gap-2">
                  <label className="sr-only" htmlFor="user-name">Display name</label>
                  <input id="user-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={cx(field, "min-w-0 flex-1")} />
                  <Button loading={busy === "name"} disabled={name.trim() === (d.displayName ?? "") || name.trim().length < 2} onClick={() => void act("name", { action: "setDisplayName", name })}>
                    Save name
                  </Button>
                </div>
              </Section>

              {d.email && !d.emailVerified && !self ? (
                <Section title="E-mail">
                  <p className="mb-2 text-xs text-[var(--ink-subtle)]">Only when you know the address is theirs, for example they wrote to you from it.</p>
                  <Button loading={busy === "confirm"} onClick={() => void act("confirm", { action: "confirmEmail" })}>
                    Mark e-mail as confirmed
                  </Button>
                </Section>
              ) : null}

              {isAgent && !self ? (
                <Section title="Plan">
                  <p className="mb-2 text-xs text-[var(--ink)]">
                    {d.plan?.kind === "plan" ? `${d.plan.name}${d.plan.scope === "agency" ? " (agency plan)" : ""} · ${d.plan.live ?? 0} of ${d.plan.limit ?? "no limit"} live` : "No plan limit"}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor="user-plan">Plan</label>
                    <select id="user-plan" value={planId} onChange={(e) => setPlanId(e.target.value)} className={cx(field, "cursor-pointer")}>
                      {agentPlans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.liveListings === null ? "agreed number" : `${p.liveListings} live`})
                        </option>
                      ))}
                    </select>
                    {chosen?.liveListings === null ? (
                      <input type="number" min={1} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Listings agreed" aria-label="Live listings agreed" className={cx(field, "w-36")} />
                    ) : null}
                    <Button variant="primary" loading={busy === "plan"} onClick={() => void act("plan", { action: "setPlan", planId, liveListings: custom ? Number(custom) : null })}>
                      Set plan
                    </Button>
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">Set a paid plan once its invoice is paid. Discovery (free, 3 listings) ends a paid plan.</p>
                </Section>
              ) : null}

              <Section title="Delete account">
                {refusal ? (
                  <p className="text-xs text-[var(--ink-subtle)]">{refusal}</p>
                ) : (
                  <>
                    <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                      Following the owner&apos;s decision: their live and draft listings are withdrawn; their sign-in, profile, saved homes and
                      searches, collections and agency links are deleted; enquiries, applications and support requests they sent are kept
                      without their personal details. This can&apos;t be undone.
                    </p>
                    <label htmlFor="delete-confirm" className="mt-3 block text-xs text-[var(--ink-subtle)]">
                      Type <span className="font-mono text-[var(--ink)]">{d.email ?? d.uid}</span> to confirm
                    </label>
                    <input id="delete-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" className={cx(field, "mt-1.5 w-full")} />
                    <Button variant="danger" className="mt-2" disabled={!confirmed} loading={deleting} onClick={() => void remove()}>
                      Delete this account
                    </Button>
                  </>
                )}
              </Section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Console part 4b: invite an admin, moderator or developer. */
export function InviteStaff({ onDone }: { onDone: () => void }) {
  const { user } = useConsole();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<InviteRole>("admin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ConsoleRequestError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function invite() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = await consoleJson<{ note: string }>(user, "/api/console/users", { method: "POST", body: JSON.stringify({ email, name, role }) });
      setNotice(body.note);
      setEmail("");
      setName("");
      onDone();
    } catch (err) {
      setError(err as ConsoleRequestError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Invite staff" description="Creates the account with its role and e-mails them a link to choose a password. Agents and sellers sign up themselves." className="mb-6">
      {error ? (
        <div className="mb-3">
          <ErrorNotice error={error} />
        </div>
      ) : null}
      {notice ? <p role="status" className="mb-3 rounded-lg border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-3 py-2 text-xs text-[var(--aurora-good)]">{notice}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs text-[var(--ink-subtle)]">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} />
        </label>
        <label className="grid gap-1.5 text-xs text-[var(--ink-subtle)]">
          E-mail address
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} className={field} />
        </label>
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1.5 text-xs text-[var(--ink-subtle)]">Role</legend>
        <div className="grid gap-2">
          {INVITE_ROLES.map((r) => (
            <label key={r} className={cx("flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-xs", role === r ? "border-[var(--brand)]/60 bg-[var(--brand-quiet)]" : "border-white/10")}>
              <input type="radio" name="invite-role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-0.5 accent-[var(--brand)]" />
              <span className="text-[var(--ink)]">{INVITE_ROLE_LABEL[r]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button variant="primary" className="mt-3" loading={busy} disabled={!email.trim() || name.trim().length < 2} onClick={() => void invite()}>
        Send invitation
      </Button>
    </Panel>
  );
}
