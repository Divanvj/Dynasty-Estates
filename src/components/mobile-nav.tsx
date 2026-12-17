"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { OPEN_ACCOUNT_MENU_EVENT } from "@/components/account-actions";
import { useAuth } from "@/components/auth-provider";

import {
  BriefcaseIcon,
  HeartIcon,
  HomeIcon,
  MapSplitIcon,
  SearchIcon,
  ShieldIcon,
  SparklesIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";
import { useUserRole, type UserRole } from "@/lib/use-user-role";
import { useAuthHref } from "@/lib/use-return-path";

type NavItem = {
  href: string;
  label: string;
  icon: typeof HomeIcon;
  /** Extra paths that should also light this tab up. */
  match?: string[];
  /** A button that opens the account menu instead of a link. */
  action?: "account";
};

/*
  Account, not Insights, closes every role's bar (owner decision, 7 Nov).
  Insights was a sample-data page in the most valuable slot on the phone;
  it is still in Tools and in the account menu. There is no account page, so
  the tab opens the same menu as the Profile button in MobileAppBar: saved
  homes, collections, enquiries, the role's portal, theme and sign in/out.
*/
const ACCOUNT: NavItem = { href: "#account", label: "Account", icon: UserIcon, action: "account" };

/**
 * Below `lg` the desktop nav is hidden, which previously left phones with no
 * navigation at all — every page compensated by stuffing links into its header,
 * which is what pushed those headers off-screen. These mirror the desktop nav.
 */
const NAV: Record<UserRole, NavItem[]> = {
  Buyer: [
    { href: "/search", label: "Browse", icon: SearchIcon, match: ["/for-sale", "/to-rent", "/property"] },
    { href: "/map-search", label: "Map", icon: MapSplitIcon },
    { href: "/ai-search", label: "AI Search", icon: SparklesIcon },
    { href: "/saved", label: "Saved", icon: HeartIcon, match: ["/collections", "/compare"] },
    ACCOUNT,
  ],
  Seller: [
    { href: "/seller/portal", label: "Dashboard", icon: HomeIcon },
    { href: "/seller/listings/new", label: "List", icon: BriefcaseIcon },
    { href: "/search", label: "Browse", icon: SearchIcon, match: ["/property", "/for-sale", "/to-rent"] },
    ACCOUNT,
  ],
  Agent: [
    { href: "/agent/dashboard", label: "Dashboard", icon: BriefcaseIcon, match: ["/agent/listings"] },
    { href: "/seller/listings/new", label: "List", icon: HomeIcon },
    { href: "/search", label: "Browse", icon: SearchIcon, match: ["/property", "/for-sale", "/to-rent"] },
    // Was Directory (/agents, the public practitioner list, still in the header).
    { href: "/agent/enquiries", label: "Enquiries", icon: UsersIcon },
    ACCOUNT,
  ],
  Moderator: [
    { href: "/admin/moderation", label: "Review", icon: ShieldIcon, match: ["/admin/audit"] },
    { href: "/search", label: "Listings", icon: SearchIcon, match: ["/property", "/for-sale", "/to-rent"] },
    ACCOUNT,
  ],
  Admin: [
    { href: "/admin", label: "Admin", icon: ShieldIcon },
    { href: "/search", label: "Listings", icon: SearchIcon, match: ["/property", "/for-sale", "/to-rent"] },
    ACCOUNT,
  ],
  Developer: [
    { href: "/console", label: "Console", icon: ShieldIcon },
    { href: "/search", label: "Browse", icon: SearchIcon, match: ["/property", "/for-sale", "/to-rent"] },
    ACCOUNT,
  ],
};

export default function MobileNav() {
  const { role, isMounted } = useUserRole();
  const pathname = usePathname();
  // The top bar's name pill is gone on phones (18 Nov), so the Account tab
  // carries the signed-in cue: the account's initial instead of the icon.
  const { user: account, profile, loading: authLoading } = useAuth();
  // Signed out, the Account tab goes straight to sign-in, as the desktop
  // header's "Sign in" does (owner, 18 Dec); the menu opens only when signed
  // in. Sign-in returns to this page.
  const signInHref = useAuthHref();
  const accountName = profile?.displayName || account?.displayName || account?.email?.split("@")[0] || "";
  const initial = isMounted && account ? accountName.charAt(0).toUpperCase() : "";

  // The auth screens are full-bleed and self-contained; a nav bar over them
  // would just be in the way.
  // The console draws its own sidebar shell.
  if (pathname?.startsWith("/auth") || pathname?.startsWith("/console")) return null;

  // Render the Buyer set during SSR/hydration so the bar never pops in late.
  const items = NAV[isMounted ? role : "Buyer"];

  const isActive = (item: NavItem) =>
    pathname === item.href ||
    pathname?.startsWith(`${item.href}/`) ||
    (item.match ?? []).some((m) => pathname?.startsWith(m));

  return (
    <nav
      aria-label="Primary"
      // The bar is SIZED from --dyn-mobile-nav-h now, not just described by it.
      // Previously each tab carried it as a `min-height` that its own content
      // overshot, so the rendered bar was 63px while the body's padding
      // reserved 68 and the property page's sticky bar offset by 59 — one bar,
      // three different numbers, and the sticky bar sat 4px under this one.
      // `box-sizing: border-box` is global, so the top border and the inset
      // padding are inside this height.
      className="fixed inset-x-0 bottom-0 z-[80] h-[calc(var(--dyn-mobile-nav-h)+env(safe-area-inset-bottom))] lg:hidden border-t border-white/70 dark:border-white/10 bg-white/85 dark:bg-surface-panel/90 backdrop-blur-xl shadow-[0_-8px_30px_rgba(15,23,42,0.10)] pb-[env(safe-area-inset-bottom)]"
    >
      {/* `w-full` and `min-w-0` are load-bearing. Without them the list sized
          itself from its content and rendered 383px against a 375px viewport in
          every role except Buyer, which scrolled the whole document sideways by
          8px on every page. A flex child defaults to `min-width: auto`, so it
          refuses to shrink below its content; `w-full` also keeps the padding
          inside the width rather than adding to it. */}
      <ul className="mx-auto flex h-full w-full max-w-lg items-stretch justify-around px-1">
        {items.map((item) => {
          const Icon = item.icon;
          if (item.action === "account" && !account && !authLoading) {
            // While auth is still loading this stays the menu button below, so
            // a signed-in visitor tapping early is not sent to sign in.
            return (
              <li key={item.href} className="min-w-0 flex-1">
                <Link
                  href={signInHref}
                  className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <span className="flex h-7 w-10 items-center justify-center rounded-full">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="max-w-full truncate text-xs font-semibold leading-none tracking-tight">
                    Sign in
                  </span>
                </Link>
              </li>
            );
          }
          if (item.action === "account") {
            return (
              <li key={item.href} className="min-w-0 flex-1">
                <button
                  type="button"
                  data-account-tab
                  aria-label={initial ? `Account, signed in as ${accountName}` : "Account, not signed in"}
                  onClick={() => window.dispatchEvent(new Event(OPEN_ACCOUNT_MENU_EVENT))}
                  className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <span className="flex h-7 w-10 items-center justify-center rounded-full">
                    {initial ? (
                      <span
                        aria-hidden="true"
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10 text-xs font-bold text-emerald-800 dark:text-emerald-300"
                      >
                        {initial}
                      </span>
                    ) : (
                      <Icon className="h-[18px] w-[18px]" />
                    )}
                  </span>
                  <span className="max-w-full truncate text-xs font-semibold leading-none tracking-tight">
                    {item.label}
                  </span>
                </button>
              </li>
            );
          }
          const active = isActive(item);
          return (
            <li key={item.href} className="min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                // No side padding: "Dashboard" needs all 70px of a fifth of a 360px phone.
                className={`flex h-full flex-col items-center justify-center gap-1 rounded-2xl py-2 transition-colors ${
                  active
                    ? "text-emerald-800 dark:text-emerald-300"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                    active ? "bg-emerald-100/90 dark:bg-emerald-500/15" : ""
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="max-w-full truncate text-xs font-semibold leading-none tracking-tight">
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
