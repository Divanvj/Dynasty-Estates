"use client";

import { multiFactor } from "firebase/auth";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { TwoStepSetup } from "@/components/two-step-setup";
import { TEST_ROLE_OPTIONS, useTestRoleSwitch } from "@/components/test-role-switcher";
import { summarise, type HealthItem } from "@/lib/health-strip";
import { SHOWCASE_ORIGIN, isShowcase } from "@/lib/site-mode";

import { showcaseNavItem } from "../_lib/showcase-nav";
import type { IssueSummary } from "../_lib/types";

import {
  ConsoleProvider,
  ConsoleRequestError,
  consoleJson,
  shortSha,
  useConsole,
  useConsoleData,
  type BuildInfo,
  type ConsoleCaller,
} from "../_lib/console-client";
import {
  BellIcon,
  CloseIcon,
  DashboardIcon,
  DatabaseIcon,
  ExternalIcon,
  GitIcon,
  HouseIcon,
  KeyIcon,
  LifebuoyIcon,
  LockSmallIcon,
  LogIcon,
  LogoutIcon,
  InboxIcon,
  MailIcon,
  MenuLinesIcon,
  PulseIcon,
  RocketIcon,
  ScanIcon,
  ShieldCheckIcon,
  SlidersIcon,
  ToggleIcon,
  UsersGearIcon,
} from "./console-icons";
import { cx, ErrorNotice, Skeleton } from "./ui";

/*
  The console shell, Aurora Glass (design 2026-12-04): a glass sidebar with the
  console's sections, a top bar with greeting, time in SAST, the live build and
  a bell for things that need attention. Access is decided by the server on
  every call (/api/console/me); this only mirrors the answer.
*/

type NavItem = { href: string; label: string; icon: (p: { className?: string }) => React.ReactNode; external?: boolean };

// Showcase Mode (spec 2026-12-17-showcase-design.md, 7.3): the switch page in
// the private showcase, a link out to it on live.
const SHOWCASE_NAV: NavItem = { ...showcaseNavItem(isShowcase() ? "showcase" : "live", SHOWCASE_ORIGIN), icon: ToggleIcon };

const NAV: Array<{ group: string; items: NavItem[] }> = [
  {
    group: "Overview",
    items: [
      { href: "/console", label: "Dashboard", icon: DashboardIcon },
      { href: "/console/go-live", label: "Go-live", icon: RocketIcon },
    ],
  },
  { group: "People", items: [
    { href: "/console/users", label: "Users", icon: UsersGearIcon },
    { href: "/console/enquiries", label: "Enquiries", icon: InboxIcon },
  ] },
  {
    group: "Health",
    items: [
      { href: "/console/performance", label: "Speed", icon: PulseIcon },
      { href: "/console/events", label: "Event log", icon: LogIcon },
    ],
  },
  {
    group: "Operations",
    items: [
      { href: "/console/listings", label: "Listings", icon: HouseIcon },
      { href: "/console/issues", label: "Resolution Center", icon: LifebuoyIcon },
      { href: "/console/maintenance", label: "Maintenance", icon: SlidersIcon },
      { href: "/console/email", label: "E-mail", icon: MailIcon },
    ],
  },
  {
    group: "Platform",
    items: [
      { href: "/console/deploys", label: "Deploys", icon: GitIcon },
      { href: "/console/firebase", label: "Firebase", icon: DatabaseIcon },
      { href: "/console/integrity", label: "Data integrity", icon: ScanIcon },
      SHOWCASE_NAV,
    ],
  },
  { group: "Account", items: [{ href: "/console/security", label: "Two-step sign-in", icon: KeyIcon }] },
];

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  return href === "/console" ? pathname === "/console" : pathname === href || pathname.startsWith(`${href}/`);
}

const SAST = "Africa/Johannesburg";

function greeting(now: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-ZA", { hour: "numeric", hourCycle: "h23", timeZone: SAST }).format(now));
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/**
 * Developer accounts only: switch the account's real role claim to use the site
 * as that role (src/components/test-role-switcher.tsx has the details).
 */
function TestAs({ onSwitched }: { onSwitched: () => void }) {
  const { role, pending, error, switchTo } = useTestRoleSwitch(onSwitched);
  return (
    <div className="mt-5 border-t border-white/[0.06] pt-4">
      <p className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-subtle)]">Use the site as</p>
      <div className="grid grid-cols-2 gap-1.5 px-1">
        {TEST_ROLE_OPTIONS.map((option) => {
          const current = option.persona === role;
          return (
            <button
              key={option.claim}
              type="button"
              title={option.hint}
              aria-pressed={current}
              disabled={Boolean(pending)}
              onClick={() => !current && void switchTo(option, option.claim !== "developer")}
              className={cx(
                "min-h-9 cursor-pointer rounded-xl px-2 text-xs font-semibold transition-all duration-200 disabled:cursor-wait",
                option.claim === "developer" && "col-span-2",
                current
                  ? "aurora-grad-fill text-white shadow-[0_4px_14px_-6px_var(--aurora-glow)]"
                  : "border border-white/[0.08] bg-white/[0.03] text-[var(--ink-muted)] hover:border-white/20 hover:text-[var(--ink)]",
              )}
            >
              {pending === option.persona ? "Switching…" : option.persona}
            </button>
          );
        })}
      </div>
      <p className="px-2.5 pt-2 text-[11px] leading-relaxed text-[var(--ink-subtle)]">
        Changes your account&rsquo;s real role, so the security rules apply as that role. You keep the console.
      </p>
      {error ? <p className="px-2.5 pt-1 text-xs text-[var(--aurora-bad)]">{error}</p> : null}
    </div>
  );
}

function BrandMark() {
  return (
    <Link href="/console" className="flex items-center gap-3 rounded-xl px-2 py-1 text-left focus-visible:outline-2 focus-visible:outline-[var(--brand)]">
      {/*
        The official Dynasty Estates mark: public/dynasty-mark.png is the glyph of
        public/dynasty-logo.png (the site header's file) cropped to its own
        edges, so it can be sized exactly. 48px black tile, 1px gradient ring,
        glyph 28px tall (58% of the tile), centred.
      */}
      <span className="aurora-grad-fill grid h-12 w-12 shrink-0 place-items-center rounded-2xl p-px shadow-[0_6px_22px_var(--aurora-glow)]">
        <span className="grid h-full w-full place-items-center rounded-[15px] bg-black">
          <Image src="/dynasty-mark.png" alt="Dynasty Estates" width={145} height={292} className="h-7 w-auto" priority />
        </span>
      </span>
      <span>
        <span className="font-display block text-xs font-medium tracking-[0.16em] text-[var(--ink)]">DYNASTY</span>
        <span className="block text-[11px] text-[var(--ink-subtle)]">Developer console</span>
      </span>
    </Link>
  );
}

function Sidebar({ caller, onNavigate, onRoleSwitched }: { caller: ConsoleCaller; onNavigate?: () => void; onRoleSwitched: () => void }) {
  const pathname = usePathname();
  const { signOut } = useAuth();
  const { user } = useConsole();
  const twoStep = multiFactor(user).enrolledFactors.length > 0;
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-3 pt-6">
        <BrandMark />
      </div>

      <nav aria-label="Console" className="flex-1 overflow-y-auto px-4 pb-4">
        {NAV.map((section) => (
          <div key={section.group} className="mt-5 first:mt-2">
            <p className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-subtle)]">{section.group}</p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active = isActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href} className="relative">
                    {active ? <span aria-hidden className="aurora-grad-fill absolute -left-4 top-2 bottom-2 w-[3px] rounded-full shadow-[0_0_12px_var(--aurora-glow)]" /> : null}
                    {item.external ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener"
                        onClick={onNavigate}
                        className="flex min-h-10 items-center gap-3 rounded-xl px-2.5 text-[13.5px] font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:bg-white/[0.05] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--brand)]"
                      >
                        <Icon className="h-[17px] w-[17px] shrink-0 text-[var(--ink-subtle)]" />
                        {item.label}
                        <ExternalIcon className="ml-auto h-3.5 w-3.5 text-[var(--ink-subtle)]" />
                      </a>
                    ) : (
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cx(
                          "flex min-h-10 items-center gap-3 rounded-xl px-2.5 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--brand)]",
                          active ? "bg-[var(--brand-quiet)] text-[var(--ink)]" : "text-[var(--ink-muted)] hover:bg-white/[0.05] hover:text-[var(--ink)]",
                        )}
                      >
                        <Icon className={cx("h-[17px] w-[17px] shrink-0", active ? "text-[var(--brand)]" : "text-[var(--ink-subtle)]")} />
                        {item.label}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className="mt-5 border-t border-white/[0.06] pt-4">
          <Link href="/" className="flex min-h-10 items-center gap-3 rounded-xl px-2.5 text-[13.5px] text-[var(--ink-muted)] hover:bg-white/[0.05] hover:text-[var(--ink)]">
            <ExternalIcon className="h-4 w-4 text-[var(--ink-subtle)]" />
            Back to the site
          </Link>
        </div>

        <TestAs onSwitched={onRoleSwitched} />
      </nav>

      <div className="p-3">
        <div className="glass glass-stroke flex items-center gap-2.5 rounded-2xl px-3 py-2.5">
          <span className="aurora-grad-fill grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold uppercase text-white">
            {(caller.email ?? "?").slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[var(--ink)]" title={caller.email ?? caller.uid}>{caller.email ?? caller.uid}</p>
            <p className="truncate text-[11px] text-[var(--ink-subtle)]">
              <span className="capitalize">{caller.role}</span>
              {caller.testingAs ? <span className="text-[var(--aurora-warn)]"> · as {caller.testingAs}</span> : null}
            </p>
            <p className={cx("mt-0.5 flex items-center gap-1 whitespace-nowrap text-[11px]", twoStep ? "text-[var(--aurora-good)]" : "text-[var(--ink-subtle)]")}>
              <ShieldCheckIcon className="h-3 w-3" />
              {twoStep ? "Two-step on" : "Two-step not set up"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-xl text-[var(--ink-subtle)] hover:bg-white/[0.06] hover:text-[var(--ink)]"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogoutIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** The bell: the health strip's problems plus open issues assigned to you. */
function Bell() {
  const { data } = useConsoleData<{ items: HealthItem[] }>("/api/console/health-summary");
  const { data: issues } = useConsoleData<IssueSummary>("/api/console/issues?summary=1");
  const problems = data ? summarise(data.items).problems : [];
  const mine = issues?.mine ?? [];
  const count = problems.length + mine.length;
  const lines = [...problems.map((p) => `${p.label}: ${p.detail}`), ...mine.map((i) => `Assigned to you: ${i.title}`)];
  return (
    <Link
      href={mine.length && !problems.length ? "/console/issues" : "/console"}
      className="relative grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-[var(--ink-muted)] hover:border-white/25 hover:text-[var(--ink)]"
      aria-label={count ? `${count} thing${count === 1 ? "" : "s"} need${count === 1 ? "s" : ""} attention` : "Nothing needs attention"}
      title={lines.join("\n") || "Nothing needs attention"}
    >
      <BellIcon className="h-[18px] w-[18px]" />
      {count ? (
        <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--aurora-rose)] px-1 text-[10px] font-bold text-white">
          {count}
        </span>
      ) : null}
    </Link>
  );
}

function TopBar({ build }: { build: BuildInfo }) {
  const now = useNow();
  const { user } = useConsole();
  const name = (user.displayName || user.email || "").split(/[\s@]/)[0];
  const date = new Intl.DateTimeFormat("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: SAST }).format(now);
  const time = new Intl.DateTimeFormat("en-ZA", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: SAST }).format(now);
  return (
    <div className="mb-6 hidden items-center gap-4 lg:flex">
      <div className="min-w-0">
        <p className="font-display text-[22px] font-normal tracking-[-0.01em] text-[var(--ink)]">
          {greeting(now)}
          {name ? `, ${name}` : ""}
        </p>
        <p className="text-[12.5px] text-[var(--ink-subtle)]">
          {date} · {time} SAST
        </p>
      </div>
      <div className="ml-auto flex items-center gap-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-[var(--ink-muted)]" title={build.builtAt ?? undefined}>
          <span className="aurora-live-dot" aria-hidden />
          Live · {build.env === "app-hosting" ? "App Hosting" : build.env} · <code className="text-[11.5px] text-[var(--ink)]">{shortSha(build.sha)}</code>
        </span>
        <Bell />
      </div>
    </div>
  );
}

function Gate({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-16">
      <div className={cx("glass glass-stroke aurora-in w-full p-8 text-center", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="mb-6 flex justify-center">
          <BrandMark />
        </div>
        {children}
      </div>
    </div>
  );
}

const gateButton = "inline-flex min-h-10 items-center rounded-xl px-5 text-xs font-semibold";

type Access =
  | { state: "loading" }
  | { state: "signed-out" }
  | { state: "denied"; message: string }
  | { state: "error"; error: ConsoleRequestError }
  | { state: "ok"; caller: ConsoleCaller; build: BuildInfo };

export default function ConsoleShell({ children, fontClassName = "" }: { children: React.ReactNode; fontClassName?: string }) {
  const { user, loading, signOut } = useAuth();
  const [access, setAccess] = useState<Access>({ state: "loading" });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    if (!user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reflects the auth provider's settled state
      setAccess({ state: "signed-out" });
      return;
    }
    consoleJson<{ caller: ConsoleCaller; build: BuildInfo }>(user, "/api/console/me")
      .then((body) => !cancelled && setAccess({ state: "ok", caller: body.caller, build: body.build }))
      .catch((error: ConsoleRequestError) => {
        if (cancelled) return;
        if (error.status === 401 || error.status === 403) setAccess({ state: "denied", message: error.message });
        else setAccess({ state: "error", error });
      });
    return () => {
      cancelled = true;
    };
  }, [user, loading, attempt]);

  // After a role switch, re-read /api/console/me so the footer shows the new role.
  const reloadCaller = () => setAttempt((n) => n + 1);

  // Close the drawer when the route changes (render-time, as MobileAppBar does).
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setDrawerOpen(false);
  }

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  let content: React.ReactNode;
  if (access.state === "loading") {
    content = (
      <div className="flex min-h-dvh">
        <div className="hidden w-[236px] shrink-0 border-r border-white/[0.06] p-5 lg:block">
          <Skeleton className="h-10 w-40" />
          <div className="mt-8 space-y-2">
            {Array.from({ length: 9 }, (_, i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-8">
          <Skeleton className="h-8 w-64" />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        </div>
      </div>
    );
  } else if (access.state === "signed-out") {
    content = (
      <Gate>
        <LockSmallIcon className="mx-auto h-6 w-6 text-[var(--brand)]" />
        <h1 className="mt-3 text-xl font-normal text-[var(--ink)]">Developer console</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--ink-subtle)]">Sign in with a developer account.</p>
        <Link href="/auth/login?next=/console" className={cx(gateButton, "aurora-grad-fill mt-6 text-white shadow-[0_8px_24px_-10px_var(--aurora-glow)]")}>
          Sign in
        </Link>
      </Gate>
    );
  } else if (access.state === "denied") {
    content = (
      <Gate>
        <LockSmallIcon className="mx-auto h-6 w-6 text-[var(--aurora-warn)]" />
        <h1 className="mt-3 text-xl font-normal text-[var(--ink)]">No console access</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--ink-subtle)]">
          {access.message} Signed in as <span className="text-[var(--ink)]">{user?.email ?? user?.phoneNumber}</span>. A role given
          recently applies after you sign out and back in.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/" className={cx(gateButton, "border border-white/12 bg-white/[0.05] text-[var(--ink)] hover:bg-white/[0.09]")}>
            Back to the site
          </Link>
          <Link href="/auth/login?next=/console" className={cx(gateButton, "aurora-grad-fill text-white")}>
            Sign in as someone else
          </Link>
        </div>
      </Gate>
    );
  } else if (access.state === "error") {
    content = (
      <div className="mx-auto flex min-h-dvh max-w-xl items-center px-4">
        <div className="w-full">
          <ErrorNotice error={access.error} onRetry={() => setAttempt((n) => n + 1)} />
        </div>
      </div>
    );
  } else if (access.caller.twoStepMissing) {
    // Two-step is required and this session has none: set it up (or sign in
    // again with the code). Only /api/console/me answers such a session.
    const enrolled = multiFactor(user!).enrolledFactors.length > 0;
    content = (
      <Gate wide>
        <LockSmallIcon className="mx-auto h-6 w-6 text-[var(--aurora-warn)]" />
        <h1 className="mt-3 text-xl font-normal text-[var(--ink)]">Two-step sign-in is required</h1>
        <p className="mx-auto mt-2 max-w-[52ch] text-[13px] leading-relaxed text-[var(--ink-subtle)]">
          {enrolled
            ? "Your account has an authenticator app, but this session was started without its code. Sign out, then sign in again and enter the code."
            : "The console now asks for a code from an authenticator app as well as your password. Set one up below, then sign out and sign in again with the code."}
        </p>
        {enrolled ? null : (
          <div className="mt-6 text-left">
            <TwoStepSetup user={user!} variant="console" onChanged={() => setAttempt((n) => n + 1)} />
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => void signOut()} className={cx(gateButton, "aurora-grad-fill cursor-pointer text-white")}>
            Sign out
          </button>
          <Link href="/" className={cx(gateButton, "border border-white/12 bg-white/[0.05] text-[var(--ink)] hover:bg-white/[0.09]")}>
            Back to the site
          </Link>
        </div>
      </Gate>
    );
  } else {
    content = (
      <ConsoleProvider value={{ user: user!, caller: access.caller, build: access.build }}>
        <div className="flex min-h-dvh">
          <aside className="sticky top-0 hidden h-dvh w-[236px] shrink-0 border-r border-white/[0.06] bg-[rgba(9,12,26,0.55)] backdrop-blur-xl lg:block">
            <Sidebar caller={access.caller} onRoleSwitched={reloadCaller} />
          </aside>

          {/* Phone and tablet: a top bar with a drawer. */}
          <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-white/[0.06] bg-[rgba(7,10,24,0.85)] px-3 backdrop-blur-xl lg:hidden">
            <BrandMark />
            <button
              type="button"
              aria-label="Open console menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-[var(--ink-muted)] hover:bg-white/[0.06]"
            >
              <MenuLinesIcon className="h-5 w-5" />
            </button>
          </div>
          {drawerOpen ? (
            <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Console menu">
              <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/60" onClick={() => setDrawerOpen(false)} />
              <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-white/[0.08] bg-[rgba(9,12,26,0.96)] shadow-2xl backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="absolute right-2 top-5 grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-[var(--ink-subtle)] hover:bg-white/[0.06]"
                >
                  <CloseIcon className="h-5 w-5" />
                </button>
                <Sidebar caller={access.caller} onNavigate={() => setDrawerOpen(false)} onRoleSwitched={reloadCaller} />
              </div>
            </div>
          ) : null}

          <main id="console-main" className="min-w-0 flex-1 px-4 pb-16 pt-20 sm:px-6 lg:px-8 lg:pt-7">
            <div className="mx-auto max-w-[1280px]">
              <TopBar build={access.build} />
              {children}
            </div>
          </main>
        </div>
      </ConsoleProvider>
    );
  }

  return (
    // `.dark` here, not on <html>: the console is always dark while the rest of
    // the site keeps the visitor's theme. `.console-aurora` scopes the Aurora
    // Glass look (aurora.css) to the console only.
    <div className={cx("dark console-aurora fixed inset-0 z-[90] overflow-y-auto text-[var(--ink)] [color-scheme:dark]", fontClassName)}>
      <div className="aurora-canvas" aria-hidden />
      <div className="relative z-[1]">{content}</div>
    </div>
  );
}
