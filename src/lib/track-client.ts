import { isBotVisitor, MAX_IMPRESSION_BATCH, type ListingEvent } from "./listing-stats";

/**
 * Browser side of listing statistics: tells /api/track that a listing was
 * viewed, saved or contacted, shown in a list or opened from one.
 * Fire-and-forget — a failed count never shows the visitor an error. A view,
 * impression or click is sent once per listing per browser session (the
 * server also ignores repeats from the same address for 30 minutes).
 */

const SESSION_KEYS: Partial<Record<ListingEvent, string>> = {
  view: "dynasty_tracked_views",
  impression: "dynasty_tracked_impressions",
  click: "dynasty_tracked_clicks",
};

/** True the first time this session; remembers it for next time. */
function firstThisSession(event: ListingEvent, listingId: string): boolean {
  const key = SESSION_KEYS[event];
  if (!key) return true;
  try {
    const seen: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    if (Array.isArray(seen) && seen.includes(listingId)) return false;
    const next = [...(Array.isArray(seen) ? seen : []), listingId].slice(-500);
    sessionStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Private mode or blocked storage: fall back to the server's own throttle.
  }
  return true;
}

/** Crawlers that run the page (Googlebot renders it) and automated browsers. */
function isBot(): boolean {
  return isBotVisitor({ userAgent: navigator.userAgent ?? "", webdriver: navigator.webdriver });
}

function send(body: string): void {
  if (isBot()) return;
  try {
    // sendBeacon survives the page unloading (a contact link opens WhatsApp).
    const sent = navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" }));
    if (!sent) {
      void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
    }
  } catch {
    // Counting must never become an error the visitor sees.
  }
}

export function trackListing(listingId: string, event: ListingEvent): void {
  if (typeof window === "undefined" || !listingId) return;
  if (!firstThisSession(event, listingId)) return;
  send(JSON.stringify({ listingId, event }));
}

/**
 * Funnel tracking (tracker 2.19). Every listing card in a search, map or home
 * list carries `data-listing-id` (and `data-listing-owner`). A card at least
 * half on screen is an impression, sent in batches every two seconds and when
 * the page is hidden; a click on its link to the listing is a click. The
 * signed-in owner's own cards are not counted. Watches the page for cards
 * added later (filters, map pop-ups, the home spotlight turning). Returns a
 * function that stops it.
 */
export function startListTracking(viewerUid: string | null): () => void {
  if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return () => {};
  const own = (el: HTMLElement) => Boolean(viewerUid) && el.dataset.listingOwner === viewerUid;
  const pending = new Set<string>();
  let timer: number | undefined;

  const flush = () => {
    window.clearTimeout(timer);
    timer = undefined;
    while (pending.size) {
      const ids = [...pending].slice(0, MAX_IMPRESSION_BATCH);
      ids.forEach((id) => pending.delete(id));
      send(JSON.stringify({ event: "impression", listingIds: ids }));
    }
  };

  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const id = el.dataset.listingId;
        if (!entry.isIntersecting || !id || own(el)) continue;
        if (!firstThisSession("impression", id)) continue;
        pending.add(id);
        timer ??= window.setTimeout(flush, 2000);
      }
    },
    { threshold: 0.5 },
  );
  const watch = (root: Element | Document) => {
    if (root instanceof HTMLElement && root.dataset.listingId) seen.observe(root);
    root.querySelectorAll<HTMLElement>("[data-listing-id]").forEach((el) => seen.observe(el));
  };
  const changes = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        // The same card now shows another listing (the home spotlight): look again.
        seen.unobserve(record.target as Element);
        seen.observe(record.target as Element);
      } else {
        record.addedNodes.forEach((node) => node instanceof Element && watch(node));
      }
    }
  });

  const onClick = (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    const href = link?.getAttribute("href") ?? "";
    if (!link || !(href.startsWith("/property/") || href.startsWith(`${location.origin}/property/`))) return;
    const card = link.closest<HTMLElement>("[data-listing-id]");
    const id = card?.dataset.listingId;
    if (!card || !id || own(card)) return;
    flush();
    trackListing(id, "click");
  };
  const onHide = () => {
    if (document.visibilityState === "hidden") flush();
  };

  watch(document);
  changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-listing-id"] });
  document.addEventListener("click", onClick, true);
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", flush);
  return () => {
    flush();
    seen.disconnect();
    changes.disconnect();
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", flush);
  };
}
