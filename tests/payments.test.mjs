import assert from "node:assert/strict";
import { addMonths, addWorkingDays, coverState, coverWords, packageBill, planRecordFromCover, setBillStatus, setCoverDates, startCover, stopClock } from "../src/lib/payments.ts";
import { listingPackages } from "../src/lib/pricing.ts";

const DAY = 86_400_000;
const now = new Date("2026-12-15T08:00:00Z"); // a Tuesday
const at = (ms) => new Date(now.getTime() + ms).toISOString();
const base = { status: "not_paid", item: packageBill(listingPackages.find((p) => p.id === "sell-90")), startsAt: null, endsAt: null, graceDays: 7, clearingUntil: null, history: [] };

// Working days and months.
assert.equal(addWorkingDays("2026-12-15T08:00:00Z", 3), "2026-12-18T08:00:00.000Z");
assert.equal(addWorkingDays("2026-12-18T08:00:00Z", 3), "2026-12-23T08:00:00.000Z", "over a weekend");
assert.equal(addMonths("2026-01-31T08:00:00Z", 1), "2026-02-28T08:00:00.000Z");

// Phases and cover.
assert.deepEqual(coverState(base, now), { phase: "not_paid", covered: false, endsAt: null, pauseAt: null });
assert.equal(coverState({ ...base, status: "paid" }, now).covered, true, "paid, waiting to go live");
assert.equal(coverState({ ...base, status: "free" }, now).phase, "free");
assert.equal(coverState({ ...base, status: "paid", endsAt: at(10 * DAY) }, now).phase, "paid");
assert.equal(coverState({ ...base, status: "paid", endsAt: at(7 * DAY) }, now).phase, "ending_soon");
const overdue = coverState({ ...base, status: "paid", endsAt: at(-1) }, now);
assert.deepEqual([overdue.phase, overdue.covered, overdue.pauseAt], ["overdue", true, at(7 * DAY - 1)]);
const ended = coverState({ ...base, status: "paid", endsAt: at(-7 * DAY) }, now);
assert.deepEqual([ended.phase, ended.covered], ["ended", false], "exactly at the grace end");
assert.equal(coverState({ ...base, status: "free", endsAt: at(-1), graceDays: 0 }, now).phase, "ended", "no grace");
assert.equal(coverState({ ...base, status: "proof_uploaded", clearingUntil: at(3600_000) }, now).phase, "clearing");
const cleared = coverState({ ...base, status: "proof_uploaded", clearingUntil: at(-1) }, now);
assert.deepEqual([cleared.phase, cleared.covered], ["proof_uploaded", false], "the clearing deadline has passed");
const extending = coverState({ ...base, status: "invoice_sent", item: { kind: "extension", days: 30, amountZAR: 299 }, endsAt: at(30 * DAY) }, now);
assert.deepEqual([extending.phase, extending.covered], ["invoice_sent", true], "an open extension bill while the cover runs");

// Status changes.
assert.equal(setBillStatus(base, "paid", { by: "a", note: "" }, now).ok, false, "a note is required");
let r = setBillStatus(base, "paid", { by: "a", note: "EFT 12 Dec" }, now);
assert.ok(r.ok);
assert.equal(r.record.endsAt, null, "a package's days start when it goes live");
r = { ok: true, record: startCover(r.record, now.toISOString()) };
assert.equal(r.record.endsAt, at(90 * DAY));
assert.equal(r.record.history.at(-1).from, "not_paid");
const plan = { ...base, item: { kind: "plan", planId: "team", months: 3, amountZAR: 799 }, planId: "solo" };
assert.equal(setBillStatus(plan, "paid", { by: "a", note: "x", months: 2 }, now).ok, false);
assert.equal(setBillStatus(plan, "paid", { by: "a", note: "x", months: 3 }, now).record.endsAt, "2027-03-15T08:00:00.000Z");
const renewing = { ...plan, planId: "team", status: "invoice_sent", endsAt: "2027-01-10T08:00:00.000Z" };
assert.equal(setBillStatus(renewing, "paid", { by: "a", note: "x", months: 3 }, now).record.endsAt, "2027-04-10T08:00:00.000Z", "a renewal runs on from the end");
const ext = { ...base, status: "invoice_sent", item: { kind: "extension", days: 30, amountZAR: 299 }, startsAt: at(-85 * DAY), endsAt: at(5 * DAY) };
assert.equal(setBillStatus(ext, "paid", { by: "a", note: "x" }, now).record.endsAt, at(35 * DAY));
assert.equal(setBillStatus({ ...base, item: null }, "paid", { by: "a", note: "x" }, now).ok, false);
const clearing = setBillStatus(base, "proof_uploaded", { by: "a", note: "Allowed while clearing", clearingUntil: addWorkingDays(now.toISOString(), 3) }, now).record;
assert.equal(coverState(clearing, now).covered, true);
const backToUnpaid = setBillStatus({ ...base, status: "paid", startsAt: at(-10 * DAY), endsAt: at(80 * DAY) }, "not_paid", { by: "a", note: "Payment reversed" }, now).record;
assert.equal(backToUnpaid.endsAt, at(80 * DAY), "moving a status back leaves the dates; setCoverDates ends cover");
assert.equal(setCoverDates(backToUnpaid, { endsAt: now.toISOString(), graceDays: 0 }, "a", "Ended", now).ok, true);

// A moderator's pause stops the clock.
assert.equal(stopClock({ ...base, status: "paid", endsAt: at(10 * DAY) }, at(-3 * DAY), now.toISOString()).endsAt, at(13 * DAY));
assert.equal(stopClock({ ...base, status: "paid", endsAt: null }, at(-3 * DAY), now.toISOString()).endsAt, null);
// The lister's words (the caller passes what the bill is for).
const day = (iso) => iso.slice(0, 10);
assert.deepEqual(coverWords(coverState(base, now), day, "package"), { label: "Not paid yet", next: "We'll e-mail you an invoice." });
assert.equal(coverWords(coverState({ ...base, status: "paid" }, now), day, "package").next, "Its days start when it goes live.");
assert.equal(coverWords(coverState({ ...base, status: "paid" }, now), day, "plan").next, "");
assert.equal(coverWords(coverState({ ...base, status: "paid", endsAt: at(10 * DAY) }, now), day, "package").next, `Ends ${day(at(10 * DAY))}.`);
assert.deepEqual(coverWords(overdue, day), { label: "Overdue", next: `Pay by ${day(overdue.pauseAt)}, or its listings pause.` });
assert.equal(coverWords(coverState({ ...base, status: "paid", endsAt: at(3 * DAY) }, now), day).label, `Ends ${day(at(3 * DAY))}`);

// An agent's stored plan, as the plan rules read it.
assert.deepEqual(planRecordFromCover({ planId: "team", status: "active", liveListings: null }, now), { planId: "team", status: "active", liveListings: null }, "recorded before A3");
assert.deepEqual(planRecordFromCover({ planId: "team", status: "ended" }, now), { planId: "team", status: "ended", liveListings: null });
const planDoc = { planId: "team", status: "paid", item: { kind: "plan", planId: "team", months: 1, amountZAR: 799 }, startsAt: at(-20 * DAY), endsAt: at(10 * DAY), graceDays: 7, clearingUntil: null, history: [] };
assert.equal(planRecordFromCover(planDoc, now).status, "active");
assert.equal(planRecordFromCover({ ...planDoc, endsAt: at(-8 * DAY) }, now).status, "ended", "past its grace");
assert.equal(planRecordFromCover({ ...planDoc, planId: undefined, status: "invoice_sent", endsAt: null }, now), null, "a first plan not yet paid: Discovery");
assert.equal(planRecordFromCover({ ...planDoc, planId: "solo", status: "proof_uploaded", clearingUntil: at(DAY) }, now).planId, "team", "while clearing, the plan being paid for");
assert.equal(planRecordFromCover({ ...planDoc, liveListings: 40 }, now).liveListings, 40, "Enterprise's agreed number");
console.log("payments: all passed");
