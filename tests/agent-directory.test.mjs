// The public agent directory (tracker 2.2): only verified practitioners with a
// current Fidelity Fund Certificate are listed, under a stable web address, with
// the areas their live listings are in. Pure rules, no Firebase.
import assert from "node:assert/strict";

import { agentAreas, agentSlug, listedInDirectory, sortDirectory } from "../src/lib/agent-directory.ts";

// --- Who is listed.
const today = "2026-12-16";
const verified = { status: "verified", fullName: "Thandi Mokoena", ffcExpiry: "2027-06-30" };
assert.equal(listedInDirectory(verified, today), true);
assert.equal(listedInDirectory({ ...verified, status: "pending" }, today), false, "not checked yet");
assert.equal(listedInDirectory({ ...verified, status: "rejected" }, today), false);
assert.equal(listedInDirectory({ ...verified, ffcExpiry: "2026-12-15" }, today), false, "certificate expired yesterday");
assert.equal(listedInDirectory({ ...verified, ffcExpiry: today }, today), true, "valid through its last day");
assert.equal(listedInDirectory({ ...verified, ffcExpiry: "" }, today), false, "no expiry date on record");
assert.equal(listedInDirectory({ ...verified, ffcExpiry: "30/06/2027" }, today), false, "not a date");
assert.equal(listedInDirectory({ ...verified, fullName: "  " }, today), false, "no name to show");
assert.equal(listedInDirectory({ ...verified, fullName: 42 }, today), false);
assert.equal(listedInDirectory(undefined, today), false);

// --- Web address: the name for people, a piece of the account id so two
// agents with one name never share an address.
assert.equal(agentSlug("Thandi Mokoena", "Xy12AbCdEfGh"), "thandi-mokoena-xy12ab");
assert.equal(agentSlug("  Jean-Pierre  du Plessis ", "abc"), "jean-pierre-du-plessis-abc");
assert.equal(agentSlug("Zoë Müller-Nkosi", "Q1w2e3r4"), "zoe-muller-nkosi-q1w2e3");
assert.equal(agentSlug("", "agent-local"), "agent-agentl", "no usable name");
assert.equal(agentSlug("!!!", "abcdef"), "agent-abcdef");
assert.notEqual(agentSlug("Sam Dlamini", "aaaaaa111"), agentSlug("Sam Dlamini", "bbbbbb111"));

// --- Areas: the cities of their live listings, most listings first, at most three.
const live = (city, suburb = "") => ({ city, suburb, status: "Published" });
assert.deepEqual(
  agentAreas([live("Pretoria"), live("Cape Town"), live("Pretoria"), live("Durban"), live("Johannesburg"), live("Cape Town"), live("Pretoria")]),
  ["Pretoria", "Cape Town", "Durban"],
);
assert.deepEqual(agentAreas([{ city: "Pretoria", status: "Sold" }, live("")]), [], "only live listings with a city");
assert.deepEqual(agentAreas([live(" Pretoria "), live("pretoria")]), ["Pretoria"], "one city, however it was typed");
assert.deepEqual(agentAreas([]), []);

// --- Order: most live listings first, then by name.
const a = (name, liveListings) => ({ uid: name, slug: name, name, agency: null, liveListings, areas: [] });
assert.deepEqual(sortDirectory([a("Zola", 1), a("Anna", 0), a("Ben", 3), a("Abe", 1)]).map((x) => x.name), ["Ben", "Abe", "Zola", "Anna"]);

console.log("agent directory: all passed");
