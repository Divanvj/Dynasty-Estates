// Console overhaul part 3: issue rules, rollback checks, two-step check, QR encoder.
// Run: node tests/console-part3.test.mjs   (Node 24 strips the TypeScript types)
import assert from "node:assert/strict";

import { issueDocId, mergeIncoming, rollbackRefusal } from "../src/lib/issues.ts";
import { encodeQr, qrVersionFor } from "../src/lib/qr.ts";
import { twoStepSatisfied } from "../src/lib/two-step.ts";

const NOW = Date.UTC(2026, 11, 5, 12);
const H = 3_600_000;

// --- issueDocId: one issue per source item ----------------------------------------
assert.equal(issueDocId("error", "abc123"), issueDocId("error", "abc123"), "stable");
assert.notEqual(issueDocId("error", "abc123"), issueDocId("job", "abc123"), "scoped by source");
assert.notEqual(issueDocId("error", "abc123"), issueDocId("error", "abc124"));
assert.match(issueDocId("support", "x/y z"), /^support_[0-9a-f]{16}$/, "safe as a Firestore id");

// --- mergeIncoming ------------------------------------------------------------------
const incoming = { source: "error", sourceRef: "fp1", title: "TypeError: x", severity: "medium", href: null, seenAt: NOW };

const created = mergeIncoming(null, incoming, NOW);
assert.equal(created.action, "create");
assert.equal(created.issue.status, "open");
assert.equal(created.issue.assignee, null);
assert.equal(created.issue.occurrences, 1);
assert.equal(created.issue.history.length, 1);
assert.equal(created.issue.history[0].by, "system");

const open = created.issue;
const touched = mergeIncoming(open, { ...incoming, seenAt: NOW + H, severity: "high" }, NOW + H);
assert.equal(touched.action, "touch");
assert.equal(touched.issue.status, "open");
assert.equal(touched.issue.lastSeenAt, NOW + H);
assert.equal(touched.issue.severity, "high", "severity only goes up");
assert.equal(mergeIncoming(touched.issue, { ...incoming, seenAt: NOW + 2 * H, severity: "low" }, NOW + 2 * H).issue.severity, "high");
assert.equal(mergeIncoming(open, incoming, NOW).action, "skip", "nothing new: no write");

const resolved = { ...open, status: "resolved", resolvedAt: NOW + H, updatedAt: NOW + H };
const again = mergeIncoming(resolved, { ...incoming, seenAt: NOW + 2 * H }, NOW + 2 * H);
assert.equal(again.action, "reopen", "an error that happens again after it was resolved reopens");
assert.equal(again.issue.status, "open");
assert.equal(again.issue.resolvedAt, null);
assert.equal(again.issue.history.at(-1).change, "Happened again");
assert.equal(mergeIncoming(resolved, { ...incoming, seenAt: NOW + H - 1 }, NOW + 2 * H).action, "skip", "older sighting: stays resolved");

const jobResolved = { ...resolved, source: "job" };
assert.equal(mergeIncoming(jobResolved, { ...incoming, source: "job", seenAt: NOW + 3 * H }, NOW + 3 * H).action, "reopen");
const supportResolved = { ...resolved, source: "support" };
assert.equal(mergeIncoming(supportResolved, { ...incoming, source: "support", seenAt: NOW + 3 * H }, NOW + 3 * H).action, "skip", "a person closed it: support does not reopen");
const wontFix = { ...open, status: "wont_fix", resolvedAt: NOW + H };
assert.equal(mergeIncoming(wontFix, { ...incoming, seenAt: NOW + 9 * H }, NOW + 9 * H).action, "skip", "won't fix never reopens");

const longHistory = { ...resolved, history: Array.from({ length: 60 }, (_, i) => ({ at: i, by: "system", change: "x" })) };
assert.ok(mergeIncoming(longHistory, { ...incoming, seenAt: NOW + 2 * H }, NOW + 2 * H).issue.history.length <= 50, "history is capped");

// --- rollbackRefusal ----------------------------------------------------------------
assert.equal(rollbackRefusal(null, "b2"), "That build was not found.");
assert.match(rollbackRefusal({ id: "b1", state: "FAILED" }, "b2"), /did not finish/);
assert.match(rollbackRefusal({ id: "b2", state: "READY" }, "b2"), /already live/);
assert.equal(rollbackRefusal({ id: "b1", state: "READY" }, "b2"), null);

// --- twoStepSatisfied -----------------------------------------------------------------
assert.equal(twoStepSatisfied({}, false), true, "switch off: everyone passes");
assert.equal(twoStepSatisfied({}, true), false);
assert.equal(twoStepSatisfied({ firebase: { sign_in_second_factor: "totp" } }, true), true);
assert.equal(twoStepSatisfied({ firebase: { sign_in_second_factor: "" } }, true), false);
assert.equal(twoStepSatisfied({ firebase: { sign_in_second_factor: true } }, true), false, "only the string Firebase sets counts");

// --- QR encoder -------------------------------------------------------------------------
const url = "otpauth://totp/Dynasty%20Estates:someone.long.name%40dynastyestates.co.za?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Dynasty%20Estates&algorithm=SHA1&digits=6&period=30";
const version = qrVersionFor(new TextEncoder().encode(url).length);
assert.equal(version, 9, "a 172-byte otpauth URL needs version 9 at level M (version 8 holds 152 bytes)");
const m = encodeQr(url);
assert.equal(m.length, 17 + 4 * version);
assert.ok(m.every((row) => row.length === m.length), "square");
const finderAt = (x, y) => {
  for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) {
    const d = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
    if (m[y + dy][x + dx] !== (d !== 2)) return false;
  }
  return true;
};
const n = m.length;
assert.ok(finderAt(0, 0) && finderAt(n - 7, 0) && finderAt(0, n - 7), "three finder patterns");
assert.equal(m[n - 8][8], true, "the dark module");
for (let i = 8; i < n - 8; i++) assert.equal(m[6][i], i % 2 === 0, "timing pattern");
assert.equal(qrVersionFor(14), 1, "version 1 at level M holds 14 bytes");
assert.equal(qrVersionFor(15), 2);
assert.equal(qrVersionFor(152), 8);
assert.equal(qrVersionFor(153), 9);
assert.throws(() => encodeQr("x".repeat(600)), /too long/);
assert.deepEqual(encodeQr("Ünïcode ✓").length, 21, "UTF-8 bytes encode");

console.log("console part 3: all assertions passed");
