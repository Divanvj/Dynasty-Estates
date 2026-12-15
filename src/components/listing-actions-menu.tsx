"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { ConfirmDialog, errorBoxClass, secondaryButtonClass } from "@/components/dashboard-ui";
import { ChevronDownIcon, EllipsisIcon } from "@/components/icons";
import { accountApi } from "@/lib/account-api";
import { copyRefusal } from "@/lib/listing-copy";
import { statusView } from "@/lib/listing-labels";
import { MOVE_COPY, ownerMoves, WITHDRAW_BODY_NO_COPY, type OwnerMove } from "@/lib/listing-status";
import { saleWords } from "@/lib/sales";
import { CLOSED_LISTING_STATUSES, type SellerListing } from "@/lib/seller-listings";
import { PUBLIC_LISTING_STATUSES } from "@/lib/types/domain";
import { useIsDeveloperAccount, useUserRole } from "@/lib/use-user-role";

/**
 * The "More" menu on a listing (lister console design 6.7), on the listing's
 * page and on each row of the lists, in three groups:
 * - Listing: edit details, photos and cover, copy as new listing;
 * - Market it: share the link, the seller or listing report;
 * - Status: under offer and back, mark as sold or let, pause, put back on the
 *   market, withdraw (last, in red).
 * Only actions that work today are listed: nothing "coming soon". Status
 * moves go through /api/listings/[id]/status; all but under offer and back on
 * the market, which are easily undone, ask first.
 *
 * The menu is positioned against the window, not its row, so a table that
 * scrolls sideways doesn't cut it off.
 */

type Props = {
  listing: SellerListing;
  basePath: "/agent/listings" | "/seller/listings";
  /** Where the editor's Save and Back return (`?from=` of the edit page). */
  from: "agent" | "seller" | "agent-list" | "portal";
  onChanged: () => void;
  /** On the listing's page: opens its sale form. Elsewhere the item opens the page with the form. */
  onMarkSold?: () => void;
  /** A three-dots button for a row, instead of "More". */
  compact?: boolean;
};

const itemShape =
  "flex min-h-11 w-full items-center rounded-lg px-2.5 text-left text-sm hover:bg-[var(--dash-card-2)] focus:bg-[var(--dash-card-2)] focus:outline-none disabled:opacity-60";
const itemClass = `${itemShape} text-slate-800 dark:text-slate-200`;

function Group({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="py-1 [&+&]:border-t [&+&]:border-[var(--dash-line)]">
      <p id={id} className="px-2.5 pb-1 pt-1.5 text-xs text-slate-500 dark:text-slate-400">
        {label}
      </p>
      {children}
    </div>
  );
}

export function ListingActionsMenu({ listing, basePath, from, onChanged, onMarkSold, compact = false }: Props) {
  const router = useRouter();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<OwnerMove | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  // The 30-day rule is checked again by the server; the page's opening time is near enough here.
  const [now] = useState(() => new Date().toISOString());

  const developer = useIsDeveloperAccount();
  const { role } = useUserRole();
  // Whoever may start a listing today may copy one (decision 14): agents and
  // developer accounts. Copy isn't offered for a listing that wasn't approved.
  const canCopy = developer || role === "Agent";
  const showCopy = canCopy && copyRefusal(listing) === null;
  const closed = CLOSED_LISTING_STATUSES.includes(listing.status);
  const isPublic = (PUBLIC_LISTING_STATUSES as readonly string[]).includes(listing.status);
  const live = listing.status === "Published" || listing.status === "Under offer";
  const moves = ownerMoves(listing, now);
  const words = saleWords(listing.listingType === "rent" ? "rental" : "sale");
  const editHref = `/seller/listings/${listing.id}/edit?from=${from}`;
  const label = `More actions for ${listing.title}`;

  // Place the menu under the button, or above it when there's more room
  // there; if neither side has room for all of it, it scrolls.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const menu = menuRef.current;
      const button = triggerRef.current?.getBoundingClientRect();
      if (!menu || !button) return;
      // On a phone the bottom tab bar (components/mobile-nav.tsx) covers the foot of the window.
      const bar = document.querySelector('nav[aria-label="Primary"]')?.getBoundingClientRect();
      const floor = bar && bar.height > 0 && bar.top < window.innerHeight ? bar.top - 8 : window.innerHeight - 8;
      const roomBelow = floor - button.bottom - 6;
      const roomAbove = button.top - 6 - 8;
      const below = menu.scrollHeight <= roomBelow || roomBelow >= roomAbove;
      menu.style.maxHeight = `${Math.max(160, below ? roomBelow : roomAbove)}px`;
      // Its right edge lines up with the button's, but never past either side of the window.
      const width = document.documentElement.clientWidth;
      menu.style.right = `${Math.max(8, Math.min(width - button.right, width - 8 - menu.offsetWidth))}px`;
      menu.style.top = below ? `${button.bottom + 6}px` : "";
      menu.style.bottom = below ? "" : `${window.innerHeight - button.top + 6}px`;
    };
    place();
    // Scrolling the page would leave the menu floating away from its button,
    // so it closes; scrolling inside the menu itself doesn't.
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  // Opening moves focus to the first item; a click outside closes.
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      // Items are reached with the arrow keys, not Tab (they are tabIndex -1).
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    }
  }

  async function apply(move: OwnerMove) {
    setBusy(true);
    setError(null);
    try {
      const result = await accountApi<{ status: string }>(`/api/listings/${listing.id}/status`, { method: "PUT", body: { move } });
      setConfirming(null);
      // Said to screen readers; the status chip shows it on screen.
      setNotice(result.status === "Submitted" ? "Sent for review." : `Now ${statusView({ status: result.status, pausedBy: move === "pause" ? "owner" : undefined, archivedReason: move === "withdraw" ? "withdrawn" : undefined }).label.toLowerCase()}.`);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    setBusy(true);
    setError(null);
    try {
      const { id } = await accountApi<{ id: string }>(`/api/listings/${listing.id}/copy`, { method: "POST" });
      close(false);
      router.push(`/seller/listings/${id}/edit?from=${from === "agent" || from === "agent-list" ? "agent" : "seller"}`);
    } catch (e) {
      setError((e as Error).message);
      close(false);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    close();
    const url = `${window.location.origin}/property/${listing.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: listing.title, url });
        return;
      } catch {
        // Cancelled, or not allowed here: fall back to copying the link.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Link copied.");
    } catch {
      setError(`The link couldn't be copied. It is ${url}`);
    }
  }

  const statusItems = moves.filter((m) => m !== "withdraw");
  const copyText = confirming ? MOVE_COPY[confirming] : null;

  return (
    <div className={compact ? "inline-flex flex-col items-end" : "contents"}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={compact ? label : undefined}
        onClick={() => setOpen((o) => !o)}
        className={
          compact
            ? "tap-44 relative inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-700 hover:bg-[var(--dash-card-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-d1)] dark:text-slate-200"
            : `${secondaryButtonClass} gap-1.5`
        }
      >
        {compact ? (
          <EllipsisIcon className="h-5 w-5" />
        ) : (
          <>
            More
            <span className="sr-only"> actions for this listing</span>
            <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
          </>
        )}
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className="fixed z-[85] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-card border border-[var(--dash-line)] bg-[var(--dash-card)] p-1.5 text-left shadow-[var(--dash-shadow)] dark:bg-[#0d1b1d]"
        >
          <Group label="Listing">
            {!closed ? (
              <>
                <Link role="menuitem" tabIndex={-1} href={editHref} className={itemClass} onClick={() => setOpen(false)}>
                  Edit details
                </Link>
                <Link role="menuitem" tabIndex={-1} href={`${editHref}&fix=photos`} className={itemClass} onClick={() => setOpen(false)}>
                  Photos and cover
                </Link>
              </>
            ) : null}
            {showCopy ? (
              <button role="menuitem" tabIndex={-1} type="button" disabled={busy} onClick={() => void copy()} className={itemClass}>
                {busy ? "Copying…" : "Copy as new listing"}
              </button>
            ) : null}
          </Group>

          <Group label="Market it">
            {isPublic ? (
              <button role="menuitem" tabIndex={-1} type="button" onClick={() => void share()} className={itemClass}>
                Share link
              </button>
            ) : null}
            <Link role="menuitem" tabIndex={-1} href={`${basePath}/${listing.id}/report`} className={itemClass} onClick={() => setOpen(false)}>
              {basePath === "/agent/listings" ? "Seller report" : "Listing report"}
            </Link>
          </Group>

          {moves.length > 0 || live ? (
            <Group label="Status">
              {statusItems
                .filter((m) => m === "underOffer" || m === "backOnMarket")
                .map((m) => (
                  // Easily undone, so no question first (design 6.7).
                  <button key={m} role="menuitem" tabIndex={-1} type="button" disabled={busy} onClick={() => { close(); void apply(m); }} className={itemClass}>
                    {MOVE_COPY[m].button}
                  </button>
                ))}
              {live ? (
                onMarkSold ? (
                  <button role="menuitem" tabIndex={-1} type="button" onClick={() => { close(false); onMarkSold(); }} className={itemClass}>
                    {words.mark}
                  </button>
                ) : (
                  <Link role="menuitem" tabIndex={-1} href={`${basePath}/${listing.id}?mark=sold`} className={itemClass} onClick={() => setOpen(false)}>
                    {words.mark}
                  </Link>
                )
              ) : null}
              {statusItems
                .filter((m) => m === "pause" || m === "putBack")
                .map((m) => (
                  <button key={m} role="menuitem" tabIndex={-1} type="button" onClick={() => { close(); setConfirming(m); }} className={itemClass}>
                    {MOVE_COPY[m].button}
                  </button>
                ))}
              {moves.includes("withdraw") ? (
                <button
                  role="menuitem" tabIndex={-1}
                  type="button"
                  onClick={() => { close(); setConfirming("withdraw"); }}
                  className={`${itemShape} font-medium text-[var(--dash-down)]`}
                >
                  {MOVE_COPY.withdraw.button}
                </button>
              ) : null}
            </Group>
          ) : null}
        </div>
      ) : null}

      <p role="status" className="sr-only">{notice}</p>
      {error ? (
        <p role="alert" className={`${errorBoxClass} mt-2 ${compact ? "max-w-xs whitespace-normal text-left" : "basis-full"}`}>
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirming !== null}
        title={copyText?.title ?? ""}
        body={confirming === "withdraw" && !canCopy ? WITHDRAW_BODY_NO_COPY : copyText?.body ?? ""}
        confirmLabel={copyText?.confirm ?? ""}
        busy={busy}
        onConfirm={() => {
          if (confirming) void apply(confirming);
        }}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}
