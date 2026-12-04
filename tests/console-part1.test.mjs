// Console overhaul part 1: access, chart maths, health strip, enquiry metrics.
// Run: node tests/console-part1.test.mjs   (Node 24 strips the TypeScript types)
import assert from "node:assert/strict";

import { consoleRoleFor } from "../src/lib/console-access.ts";
import { ringDash, scalePoints, smoothPath } from "../src/lib/chart-math.ts";
import { goLiveShare, summarise, uptimeLabel } from "../src/lib/health-strip.ts";
import { avgFirstReplyHours, dailyCounts, needsReply, stageCounts } from "../src/lib/enquiry-metrics.ts";

const H = 3_600_000;
const D = 24 * H;

// --- consoleRoleFor: developers only (design, 4 Dec 2026) ----------------------
assert.equal(consoleRoleFor({ role: "developer" }), "developer");
assert.equal(consoleRoleFor({ role: "admin", developer: true }), "developer"); // a developer testing as admin
assert.equal(consoleRoleFor({ role: "admin" }), null);
assert.equal(consoleRoleFor({ role: "moderator" }), null);
assert.equal(consoleRoleFor({ developer: "true" }), null);
assert.equal(consoleRoleFor({}), null);

// --- chart maths ------------------------------------------------------------------
const half = ringDash(50, 58);
assert.ok(Math.abs(half.offset - half.circumference / 2) < 1e-9);
assert.equal(ringDash(140, 58).offset, 0);
assert.equal(ringDash(-5, 58).offset, ringDash(-5, 58).circumference);
const flat = scalePoints([1, 1, 1], 100, 50, 0);
assert.equal(flat.length, 3);
assert.ok(flat.every(([, y]) => y === flat[0][1]), "a flat series stays flat (no divide by zero)");
assert.equal(flat[0][0], 0);
assert.equal(flat[2][0], 100);
const up = scalePoints([0, 10], 100, 50, 0);
assert.ok(up[1][1] < up[0][1], "higher values sit higher (smaller y)");
assert.deepEqual(scalePoints([], 100, 50), []);
assert.deepEqual(scalePoints([7], 100, 50, 0), [[0, 25]]);
const path = smoothPath([[0, 10], [10, 0]]);
assert.ok(path.startsWith("M0,10"));
assert.equal(path.split("C").length - 1, 1);
assert.equal(smoothPath([]), "");

// --- health strip -------------------------------------------------------------------
const ok = { id: "a", label: "A", state: "ok", detail: "" };
const warn = { id: "b", label: "B", state: "warning", detail: "" };
const unk = { id: "c", label: "C", state: "unknown", detail: "" };
const bad = { id: "d", label: "D", state: "error", detail: "" };
assert.deepEqual(summarise([ok, warn, unk]), { state: "warning", problems: [warn, unk] });
assert.deepEqual(summarise([ok, ok]), { state: "ok", problems: [] });
assert.deepEqual(summarise([unk, bad, warn]), { state: "error", problems: [bad, warn, unk] });
assert.deepEqual(summarise([ok, unk]), { state: "unknown", problems: [unk] });
assert.equal(goLiveShare([{ state: "ok" }, { state: "ok" }, { state: "warning" }, { state: "error" }]), 50);
assert.equal(goLiveShare([{ state: "ok" }, { state: "ok" }, { state: "ok" }]), 100);
assert.equal(goLiveShare([]), null);
const now = Date.parse("2026-12-10T12:00:00Z");
assert.equal(uptimeLabel(null, null, now), "No data yet");
assert.match(uptimeLabel(0.999, "2026-12-05T08:00:00Z", now), /collecting since 5 Dec/);
assert.match(uptimeLabel(1, "2026-12-01T08:00:00Z", now), /7 days/);

// --- enquiry metrics -----------------------------------------------------------------
assert.deepEqual(stageCounts([{}, { status: "viewing" }, { status: "new" }]), { new: 2, viewing: 1 });
assert.equal(avgFirstReplyHours([{ createdAt: 0, firstRespondedAt: H }, { createdAt: 0, firstRespondedAt: null }]), 1);
assert.equal(avgFirstReplyHours([{ createdAt: 0, firstRespondedAt: 2 * H }, { createdAt: H, firstRespondedAt: 5 * H }]), 3);
assert.equal(avgFirstReplyHours([{ createdAt: 0, firstRespondedAt: null }]), null);
assert.equal(
  needsReply([{ status: "new", createdAt: now - 25 * H }, { status: "new", createdAt: now - 2 * H }, { status: "contacted", createdAt: now - 48 * H }, { createdAt: now - 30 * H }], now),
  2,
);
assert.equal(needsReply([{ status: "new", createdAt: null }], now), 0);
// SAST days, oldest first: today 10 Dec (SAST) has 1, yesterday 2, the day before 0.
assert.deepEqual(dailyCounts([now, now - D, now - D], 3, now), [0, 2, 1]);
// 23:00 UTC on 9 Dec is 01:00 SAST on 10 Dec: it counts today.
assert.deepEqual(dailyCounts([Date.parse("2026-12-09T23:00:00Z")], 2, now), [0, 1]);
// Older than the window, or in the future, is ignored.
assert.deepEqual(dailyCounts([now - 10 * D, now + 2 * D], 3, now), [0, 0, 0]);

console.log("console-part1: all checks passed");
