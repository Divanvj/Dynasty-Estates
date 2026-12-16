/**
 * The public agent directory (tracker 2.2), pure rules. The directory used to
 * be four made-up agents with invented certificate numbers, phone numbers and
 * e-mail addresses; it now lists only real practitioners whom Dynasty has
 * verified and whose Fidelity Fund Certificate is current.
 *
 * Only the name, the agency and where their live listings are leave the
 * server: the certificate number, phone and e-mail stay private, as in
 * server/listing-lister.ts. The server side is server/agent-directory.ts.
 */

export type DirectoryAgent = {
  uid: string;
  /** `/agents/<slug>`. */
  slug: string;
  name: string;
  agency: string | null;
  liveListings: number;
  /** Cities of their live listings, most listings first, at most three. */
  areas: string[];
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Listed only once verified, with a name to show and a certificate that is
 * valid today (`today` is the SAST calendar day, "YYYY-MM-DD"). A missing or
 * malformed expiry date keeps an agent out: the directory promises a current
 * certificate.
 */
export function listedInDirectory(record: Record<string, unknown> | undefined, today: string): boolean {
  if (!record || record.status !== "verified") return false;
  if (typeof record.fullName !== "string" || !record.fullName.trim()) return false;
  const expiry = record.ffcExpiry;
  return typeof expiry === "string" && DAY.test(expiry) && expiry >= today;
}

/** The agent's web address: their name, then the start of their account id so two agents with one name never share one. */
export function agentSlug(name: string, uid: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const tail = uid.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toLowerCase();
  return `${words || "agent"}-${tail}`;
}

/** The cities an agent's live listings are in, most listings first, at most three. */
export function agentAreas(listings: Array<{ city?: unknown; status?: unknown }>): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const listing of listings) {
    if (listing.status !== "Published" || typeof listing.city !== "string") continue;
    const name = listing.city.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const seen = counts.get(key);
    if (seen) seen.n += 1;
    else counts.set(key, { name, n: 1 });
  }
  return [...counts.values()]
    .sort((x, y) => y.n - x.n || x.name.localeCompare(y.name))
    .slice(0, 3)
    .map((c) => c.name);
}

/** Most live listings first, then by name. */
export function sortDirectory<T extends Pick<DirectoryAgent, "name" | "liveListings">>(agents: T[]): T[] {
  return [...agents].sort((x, y) => y.liveListings - x.liveListings || x.name.localeCompare(y.name));
}
