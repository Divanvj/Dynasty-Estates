// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { agentAreas, agentSlug, listedInDirectory, sortDirectory, type DirectoryAgent } from "@/lib/agent-directory";
import { sastToday } from "@/lib/practitioner-compliance";

import { isDeveloperAccount } from "./claims";
import { adminAuth, adminDb } from "./firebase-admin";
import { notifyEnquiry, NotifyError, type Caller } from "./notify";

/**
 * Developer accounts are the builders' test logins (CLAUDE.md). A verified
 * practitioner record on one is test data, so it is never shown in the public
 * directory or linked from a listing.
 */
export async function testAccountIds(uids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < uids.length; i += 100) {
    const { users } = await adminAuth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const user of users) if (isDeveloperAccount(user.customClaims)) found.add(user.uid);
  }
  return found;
}

/**
 * The public agent directory (tracker 2.2): verified practitioners with a
 * current Fidelity Fund Certificate, read with the Admin SDK because
 * `practitioners/{uid}` is private to its owner and admins. Only the name, the
 * agency and their live listings leave this module (lib/agent-directory.ts).
 */
export async function listDirectoryAgents(now = new Date()): Promise<DirectoryAgent[]> {
  const db = adminDb();
  const today = sastToday(now.getTime());
  const [practitioners, live] = await Promise.all([
    db.collection("practitioners").where("status", "==", "verified").get(),
    db.collection("properties").where("status", "==", "Published").get(),
  ]);
  const byOwner = new Map<string, Array<{ city?: unknown; status?: unknown }>>();
  for (const doc of live.docs) {
    const ownerId = doc.get("ownerId");
    if (typeof ownerId !== "string" || !ownerId) continue;
    // Dynasty's example homes are not the agent's own, whoever's account holds them.
    if (doc.get("example") === true) continue;
    const mine = byOwner.get(ownerId) ?? [];
    mine.push({ city: doc.get("city"), status: doc.get("status") });
    byOwner.set(ownerId, mine);
  }
  const listed = practitioners.docs.filter((doc) => listedInDirectory(doc.data(), today));
  const tests = await testAccountIds(listed.map((doc) => doc.id));
  const agents = listed
    .filter((doc) => !tests.has(doc.id))
    .map((doc): DirectoryAgent => {
      const name = String(doc.get("fullName")).trim();
      const agency = typeof doc.get("agencyName") === "string" ? String(doc.get("agencyName")).trim() : "";
      const listings = byOwner.get(doc.id) ?? [];
      return { uid: doc.id, slug: agentSlug(name, doc.id), name, agency: agency || null, liveListings: listings.length, areas: agentAreas(listings) };
    });
  return sortDirectory(agents);
}

/** One agent by their web address, or null (not listed, or no such agent). */
export async function findDirectoryAgent(slug: string, now = new Date()): Promise<DirectoryAgent | null> {
  if (!/^[a-z0-9-]{1,140}$/.test(slug)) return null;
  return (await listDirectoryAgents(now)).find((agent) => agent.slug === slug) ?? null;
}

/**
 * A message to an agent from their directory card or profile. Filed in
 * `inquiries` with the agent as owner, so it lands in their enquiries like a
 * listing enquiry, and the agent is e-mailed. Before, these messages were saved
 * with no owner and reached nobody but the admins.
 */
export async function sendAgentEnquiry(caller: Caller, slug: unknown, notes: unknown): Promise<{ id: string }> {
  if (typeof slug !== "string") throw new NotifyError("Choose an agent.", 400);
  const text = typeof notes === "string" ? notes.trim() : "";
  if (!text) throw new NotifyError("Write a message first.", 400);
  if (text.length > 2000) throw new NotifyError("Keep the message under 2,000 characters.", 400);
  const agent = await findDirectoryAgent(slug);
  if (!agent) throw new NotifyError("That agent isn't listed on Dynasty any more.", 404);
  if (agent.uid === caller.uid) throw new NotifyError("This is your own profile.", 400);
  const ref = await adminDb().collection("inquiries").add({
    userId: caller.uid,
    userEmail: caller.email,
    propertyId: `agent:${agent.uid}`,
    propertyTitle: `Message for ${agent.name}${agent.agency ? ` (${agent.agency})` : ""}`.slice(0, 300),
    ownerId: agent.uid,
    kind: "message",
    notes: text,
    status: "new",
    createdAt: FieldValue.serverTimestamp(),
  });
  // The e-mail is best effort: the message is in the agent's enquiries either way.
  await notifyEnquiry(caller, ref.id).catch((error) => console.error("[agents/enquiry] e-mail not sent:", error));
  return { id: ref.id };
}
