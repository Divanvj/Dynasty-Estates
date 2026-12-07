"use client";

import { useMemo, useState } from "react";

import { ConsoleRequestError, consoleJson, dateTime, timeAgo, useConsole, useConsoleData } from "../_lib/console-client";
import type { ConsoleUser } from "../_lib/types";
import { CircleCheckIcon, ShieldCheckIcon, UsersGearIcon } from "../_components/console-icons";
import { Button, Empty, ErrorNotice, PageHeader, Panel, Pill, RefreshButton, Segmented, SkeletonRows, StatTile, StateBadge, cx } from "../_components/ui";
import { InviteStaff, UserDrawer } from "./user-drawer";

/*
  Users (console design, part 2): accounts grouped as Buyers, Private listers,
  Agents, Staff and Developers, with the existing role controls plus a
  password-reset e-mail. Every change is recorded in the event log.
*/

const ROLES = ["buyer", "seller", "agent", "moderator", "admin", "developer"] as const;
const ROLE_LABEL: Record<string, string> = {
  buyer: "Buyer",
  seller: "Private lister",
  agent: "Agent",
  moderator: "Moderator",
  admin: "Admin",
  developer: "Developer",
};

type Group = ConsoleUser["group"];
const GROUPS: Array<{ id: Group; label: string; hint: string }> = [
  { id: "buyer", label: "Buyers", hint: "including accounts with no role yet" },
  { id: "seller", label: "Private listers", hint: "selling or letting their own home" },
  { id: "agent", label: "Agents", hint: "estate agents" },
  { id: "staff", label: "Staff", hint: "admins and moderators" },
  { id: "developer", label: "Developers", hint: "console access" },
];

const PROVIDER: Record<string, string> = { password: "E-mail & password", "google.com": "Google", phone: "Phone" };

type Pending =
  | { uid: string; kind: "role"; role: string }
  | { uid: string; kind: "disable" | "enable" | "revoke" | "reset" | "removeTwoStep" };

const QUESTION: Record<Exclude<Pending["kind"], "role">, string> = {
  revoke: "Sign this account out on every device?",
  disable: "Disable sign-in for this account?",
  enable: "Allow this account to sign in again?",
  reset: "E-mail this account a link to choose a new password?",
  removeTwoStep: "Remove this account's authenticator app (a lost phone)? It signs in with its password alone until it sets one up again, and is signed out everywhere.",
};

function Check({ on, yes, no }: { on: boolean; yes: string; no: string }) {
  return on ? (
    <span className="inline-flex items-center gap-1 text-[var(--aurora-good)]">
      <CircleCheckIcon className="h-3.5 w-3.5" /> {yes}
    </span>
  ) : (
    <span className="text-[var(--ink-subtle)]">{no}</span>
  );
}

export default function UsersPage() {
  const { user: me, caller } = useConsole();
  const { data, error, loading, refresh, loadedAt } = useConsoleData<{ users: ConsoleUser[] }>("/api/console/users");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Group | "all">("all");
  const [roleDraft, setRoleDraft] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ConsoleRequestError | null>(null);
  const [openUid, setOpenUid] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const all = useMemo(() => data?.users ?? [], [data]);
  const counts = useMemo(() => {
    const out = { buyer: 0, seller: 0, agent: 0, staff: 0, developer: 0 } as Record<Group, number>;
    for (const u of all) out[u.group] += 1;
    return out;
  }, [all]);
  const withEmail = all.filter((u) => u.email);
  const confirmedPct = withEmail.length ? Math.round((withEmail.filter((u) => u.emailVerified).length / withEmail.length) * 100) : null;
  const twoStep = all.filter((u) => u.twoStep).length;
  const signedInWeek = all.filter((u) => u.lastSignInAt && Date.parse(u.lastSignInAt) > (loadedAt ?? 0) - 7 * 86_400_000).length;

  const users = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all
      .filter((u) => group === "all" || u.group === group)
      .filter((u) => !q || `${u.email ?? ""} ${u.phone ?? ""} ${u.displayName ?? ""} ${u.uid} ${u.role ?? ""}`.toLowerCase().includes(q));
  }, [all, group, query]);

  const stillActive = all.filter((u) => u.retiredTestAccount && !u.disabled);

  async function apply(action: Pending) {
    setBusy(true);
    setActionError(null);
    setMessage(null);
    try {
      const body =
        action.kind === "role"
          ? { action: "setRole", uid: action.uid, role: action.role }
          : action.kind === "revoke"
            ? { action: "revokeSessions", uid: action.uid }
            : action.kind === "reset"
              ? { action: "sendPasswordReset", uid: action.uid }
              : action.kind === "removeTwoStep"
                ? { action: "removeTwoStep", uid: action.uid }
                : { action: "setDisabled", uid: action.uid, disabled: action.kind === "disable" };
      const result = await consoleJson<{ note?: string }>(me, "/api/console/users", { method: "PATCH", body: JSON.stringify(body) });
      setMessage(result.note ?? "Done. The change is recorded in the event log.");
      setPending(null);
      setRoleDraft((d) => {
        const next = { ...d };
        delete next[action.uid];
        return next;
      });
      await refresh();
    } catch (err) {
      setActionError(err as ConsoleRequestError);
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Users"
        description="Every account, grouped by what it is for. Role changes set the claim the security rules enforce and sign the account out so the change applies at once. Every change is recorded in the event log."
        actions={
          <>
            <Button variant="primary" onClick={() => setInviting((v) => !v)} aria-expanded={inviting}>
              Invite staff
            </Button>
            <RefreshButton onClick={refresh} loading={loading} loadedAt={loadedAt} />
          </>
        }
      />

      {inviting ? <InviteStaff onDone={() => void refresh()} /> : null}

      {error ? <ErrorNotice error={error} onRetry={refresh} /> : null}

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatTile label="Accounts" icon={<UsersGearIcon className="h-4 w-4" />} value={data ? all.length : "—"} sub={data ? `${signedInWeek} signed in during the last 7 days` : undefined} />
        <StatTile
          label="E-mail confirmed"
          value={confirmedPct === null ? "—" : `${confirmedPct}%`}
          sub="of accounts with an e-mail address"
          tone={confirmedPct === null ? "neutral" : confirmedPct >= 80 ? "good" : "warn"}
        />
        <StatTile
          label="Two-step sign-in"
          icon={<ShieldCheckIcon className="h-4 w-4" />}
          value={data ? twoStep : "—"}
          sub={data ? `of ${all.length} accounts use an authenticator app` : undefined}
        />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGroup(group === g.id ? "all" : g.id)}
            aria-pressed={group === g.id}
            className={cx(
              "glass glass-stroke glass-hover cursor-pointer p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]",
              group === g.id && "ring-1 ring-[var(--brand)]/60",
            )}
          >
            <span className="block text-xs font-medium text-[var(--ink-muted)]">{g.label}</span>
            <span className="font-display mt-2 block text-[28px] leading-none text-[var(--ink)] tabular-nums">{data ? counts[g.id] : "—"}</span>
            <span className="mt-1.5 block text-[11px] leading-snug text-[var(--ink-subtle)]">{g.hint}</span>
          </button>
        ))}
      </div>

      {stillActive.length ? (
        <Panel
          className="mb-6"
          title="Old test accounts can still sign in"
          description="Their passwords are in the public repo's git history. Disable them below; testing now uses developer accounts that switch role from the console sidebar."
        >
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {stillActive.map((u) => (
              <li key={u.uid} className="rounded-xl border border-white/[0.06] bg-black/20 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold capitalize text-[var(--ink)]">{u.retiredTestRole}</span>
                  <StateBadge state="error" label="Active" />
                </div>
                <p className="mt-1 truncate text-[var(--ink-subtle)]">{u.email}</p>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="max-w-full overflow-x-auto">
            <Segmented
              value={group}
              onChange={(v) => setGroup(v)}
              options={[{ value: "all", label: "All" }, ...GROUPS.map((g) => ({ value: g.id, label: g.label }))]}
              label="Show group"
            />
          </div>
          <label className="relative w-full sm:w-72">
            <span className="sr-only">Find an account</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find by e-mail, phone, name or role"
              className="min-h-9 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--brand)]/60 focus:outline-none"
            />
          </label>
        </div>
        <span className="text-xs text-[var(--ink-subtle)] tabular-nums">{data ? `${users.length} of ${all.length} accounts` : ""}</span>
      </div>

      {message ? <p className="mb-3 rounded-lg border border-[rgba(69,227,167,0.25)] bg-[rgba(69,227,167,0.07)] px-3 py-2 text-xs text-[var(--aurora-good)]">{message}</p> : null}
      {actionError ? (
        <div className="mb-3">
          <ErrorNotice error={actionError} />
        </div>
      ) : null}

      {!data && loading ? (
        <SkeletonRows rows={6} />
      ) : users.length === 0 ? (
        <Empty title="No matching accounts" />
      ) : (
        <div className="glass glass-stroke overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[var(--ink-subtle)]">
                <th scope="col" className="px-4 py-3 font-medium">Account</th>
                <th scope="col" className="px-3 py-3 font-medium">Role</th>
                <th scope="col" className="px-3 py-3 font-medium">Sign-in method</th>
                <th scope="col" className="px-3 py-3 font-medium">E-mail</th>
                <th scope="col" className="px-3 py-3 font-medium">Two-step</th>
                <th scope="col" className="px-3 py-3 font-medium">Last sign-in</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const self = u.uid === caller.uid;
                const draft = roleDraft[u.uid] ?? u.role ?? "buyer";
                const roleChanged = draft !== (u.role ?? "buyer");
                const developerLocked = (draft === "developer" || u.role === "developer") && caller.role !== "developer";
                const confirming = pending?.uid === u.uid ? pending : null;
                return (
                  <tr key={u.uid} className={cx("border-b border-white/[0.04] align-top last:border-0", u.disabled && "opacity-60")}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[var(--ink)]">
                        <button
                          type="button"
                          onClick={() => setOpenUid(u.uid)}
                          className="cursor-pointer break-all text-left hover:text-[var(--brand)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
                        >
                          {u.email ?? u.phone ?? "no e-mail"}
                        </button>{" "}
                        {self ? <Pill tone="brand">you</Pill> : null}
                      </p>
                      <p className="mt-0.5 text-[var(--ink-subtle)]">
                        {u.displayName ?? "no name"} · joined <span title={dateTime(u.createdAt)}>{timeAgo(u.createdAt)}</span>
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {u.disabled ? <Pill tone="bad">disabled</Pill> : null}
                        {!u.hasProfile ? <Pill tone="warn">no profile</Pill> : null}
                        {u.profileRole && u.profileRole !== (u.role ?? "buyer") ? <Pill tone="warn">profile says {u.profileRole}</Pill> : null}
                        {u.retiredTestAccount ? <Pill>old test account</Pill> : null}
                        {u.testingAs ? <Pill tone="brand">testing as {u.testingAs}</Pill> : null}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <label className="sr-only" htmlFor={`role-${u.uid}`}>
                        Role for {u.email ?? u.uid}
                      </label>
                      <select
                        id={`role-${u.uid}`}
                        value={draft}
                        disabled={self || busy}
                        onChange={(e) => {
                          setRoleDraft((d) => ({ ...d, [u.uid]: e.target.value }));
                          setPending(null);
                        }}
                        className="min-h-9 cursor-pointer rounded-lg border border-white/10 bg-black/30 px-2 text-xs text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                            {r === "buyer" && !u.role ? " (no role yet)" : ""}
                          </option>
                        ))}
                      </select>
                      {roleChanged ? (
                        <div className="mt-2 flex flex-col gap-1.5">
                          {developerLocked ? (
                            <p className="text-[var(--aurora-warn)]">Only a developer can grant or remove the developer role.</p>
                          ) : confirming?.kind === "role" ? (
                            <div className="flex gap-1.5">
                              <Button variant="primary" loading={busy} onClick={() => void apply(confirming)}>
                                Make {ROLE_LABEL[draft].toLowerCase()}
                              </Button>
                              <Button variant="ghost" onClick={() => setPending(null)}>
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <Button onClick={() => setPending({ uid: u.uid, kind: "role", role: draft })}>Apply</Button>
                          )}
                        </div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-[var(--ink-muted)]">{u.providers.map((p) => PROVIDER[p] ?? p).join(", ") || "none"}</td>
                    <td className="whitespace-nowrap px-3 py-3">{u.email ? <Check on={u.emailVerified} yes="Confirmed" no="Not confirmed" /> : <span className="text-[var(--ink-subtle)]">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <Check on={u.twoStep} yes="On" no="Off" />
                      {u.twoStep && !self ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setPending({ uid: u.uid, kind: "removeTwoStep" })}
                          className="ml-2 cursor-pointer text-[11px] text-[var(--ink-subtle)] underline-offset-2 hover:text-[var(--ink)] hover:underline disabled:cursor-not-allowed"
                          title="For a lost phone: removes the account's authenticator app"
                        >
                          Remove
                        </button>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-[var(--ink-muted)]" title={dateTime(u.lastSignInAt)}>
                      {timeAgo(u.lastSignInAt)}
                    </td>
                    <td className="px-4 py-3">
                      {confirming && confirming.kind !== "role" ? (
                        <div className="flex flex-col items-end gap-1.5">
                          <p className="max-w-[240px] text-right text-[var(--ink-muted)]">{QUESTION[confirming.kind]}</p>
                          <div className="flex gap-1.5">
                            <Button variant={confirming.kind === "disable" || confirming.kind === "removeTwoStep" ? "danger" : "primary"} loading={busy} onClick={() => void apply(confirming)}>
                              {confirming.kind === "reset" ? "Send e-mail" : "Confirm"}
                            </Button>
                            <Button variant="ghost" onClick={() => setPending(null)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            disabled={busy || !u.canResetPassword}
                            title={u.canResetPassword ? "E-mail a link to choose a new password" : "Only for e-mail-and-password accounts with a real address"}
                            onClick={() => setPending({ uid: u.uid, kind: "reset" })}
                          >
                            Reset password
                          </Button>
                          <Button variant="ghost" disabled={busy} onClick={() => setPending({ uid: u.uid, kind: "revoke" })}>
                            Sign out
                          </Button>
                          {!self ? (
                            <Button
                              variant={u.disabled ? "secondary" : "ghost"}
                              disabled={busy}
                              onClick={() => setPending({ uid: u.uid, kind: u.disabled ? "enable" : "disable" })}
                              className={u.disabled ? undefined : "text-[var(--aurora-bad)]"}
                            >
                              {u.disabled ? "Enable" : "Disable"}
                            </Button>
                          ) : null}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {openUid ? <UserDrawer uid={openUid} onClose={() => setOpenUid(null)} onChanged={() => void refresh()} onDeleted={setMessage} /> : null}
    </>
  );
}
