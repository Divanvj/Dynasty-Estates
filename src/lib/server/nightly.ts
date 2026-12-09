// Server code only (audit item 3.2): importing this from a Client Component
// fails the build, so nothing here (keys, Admin SDK) can reach the browser.
import "server-only";

import { SITE_URL } from "@/lib/site-url";

import { recordConsoleEvent, type ConsoleCaller } from "./console-auth";
import { runIntegrityScan } from "./console-data";
import { raiseIntegrityIssues, settleNightlyIssues, type NightlyStep } from "./console-issues";
import { runVerificationReminders } from "./email-verification";
import { adminDb } from "./firebase-admin";
import { runHealthProbes } from "./health";
import { deleteOldStats, retentionCutoff } from "./listing-stats";
import { alertRecipients, deleteExpiredMailRetries, sendMail } from "./mail";
import { opsAlertEmail } from "./mail-templates";
import { NIGHTLY_DOC } from "./platform-checks";
import { runFfcReminders } from "./practitioner-reminders";
import { runPriceDropAlerts } from "./price-drops";
import { runSavedSearchAlerts } from "./saved-searches";
import { cleanUpListingFiles, GRACE_DAYS } from "./storage-cleanup";
import { runWeeklyReports, sastWeekday } from "./weekly-report";

/*
  The nightly jobs (docs/blaze/SETUP-PLAN.md, B2), run at 00:00 UTC = 02:00
  SAST by Cloud Scheduler job `dynasty-nightly` through /api/cron/nightly, or
  by a developer with "Run now" in /console/maintenance:
    1. health probes against the production site,
    2. the read-only data integrity scan (findings become issues),
    3. listing_stats retention (days older than 13 months are deleted), and
       failed e-mails kept for a resend past MAIL_RETRY_DAYS (14 days),
    4. listing files nothing refers to any more (storage-cleanup.ts),
    5. saved-search alert e-mails,
    5b. one reminder to new accounts that haven't confirmed their e-mail (S1-6),
    5c. price-drop alerts on saved homes and saved-search matches (S1-10),
    5d. certificate expiry reminders to agents at 60 / 30 / 7 days (S1-9),
    6. on Mondays (SAST), the weekly listing report e-mails.
  The e-mail jobs cap how many they send per run; whatever is left over goes
  out the next night, and each job keeps its own "already sent" records, so a
  second run the same night does not send the same e-mail twice.
  Each step's result goes to console_events as actor "system" and to
  platform_config/nightly (`steps`), which the go-live list, the health strip
  and Maintenance read. A failed step raises an issue in the Resolution Center.
*/

export type NightlyResult = { ok: boolean; ms: number; failures: string[]; steps: NightlyStep[]; report: Record<string, unknown> };

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function runNightly(trigger: ConsoleCaller | null = null): Promise<NightlyResult> {
  const started = Date.now();
  const report: Record<string, unknown> = {};
  const failures: string[] = [];
  const steps: NightlyStep[] = [];

  /** Runs one step; it runs even if an earlier one failed. `fail` is the failure text, if any. */
  async function step(id: string, label: string, run: () => Promise<{ summary: string; fail?: string | null }>) {
    try {
      const { summary, fail } = await run();
      if (fail) failures.push(fail);
      steps.push({ id, label, ok: !fail, summary });
    } catch (error) {
      failures.push(`${id}: ${errorText(error)}`);
      steps.push({ id, label, ok: false, summary: `Did not finish: ${errorText(error)}` });
    }
  }

  if (trigger) {
    await recordConsoleEvent(trigger, "nightly.run_now", "Ran the nightly jobs by hand from Maintenance");
  }

  await step("health", "Health check", async () => {
    const probes = await runHealthProbes(SITE_URL);
    const failed = probes.filter((p) => !p.ok);
    report.health = { failed: failed.length, probes };
    const summary = `Nightly health check: ${failed.length ? `${failed.length} failed (${failed.map((p) => p.label).join(", ")})` : "all passed"}`;
    await recordConsoleEvent(null, "nightly.health", summary, {
      failed: failed.length,
      origin: SITE_URL,
      probes: probes.map((p) => `${p.id}:${p.ok ? "ok" : "fail"}:${p.ms}ms`),
    });
    return { summary, fail: failed.length ? `health: ${failed.map((p) => p.id).join(", ")}` : null };
  });

  await step("integrity", "Data integrity scan", async () => {
    const scan = await runIntegrityScan();
    const problems = scan.findings.filter((f) => f.severity !== "info").reduce((n, f) => n + f.items.length, 0);
    report.integrity = { problems, checks: scan.findings.map((f) => `${f.check}:${f.items.length}`) };
    const summary = `Nightly integrity scan: ${problems} problem(s)`;
    await recordConsoleEvent(null, "nightly.integrity", summary, { problems, checks: scan.findings.map((f) => `${f.check}:${f.items.length}`) });
    // Problems are issues of their own (Resolution Center), not a failed run.
    await raiseIntegrityIssues(scan.findings, Date.parse(scan.ranAt) || Date.now());
    return { summary };
  });

  await step("retention", "Old listing stats", async () => {
    const cutoff = retentionCutoff();
    const { deleted, more } = await deleteOldStats(cutoff);
    report.retention = { cutoff, deleted, more };
    const summary = `Nightly stats clean-up: ${deleted} day record(s) before ${cutoff} deleted${more ? ", more left for tomorrow" : ""}`;
    await recordConsoleEvent(null, "nightly.retention", summary, { cutoff, deleted, more });
    return { summary };
  });

  await step("mail_retry", "Old failed e-mails", async () => {
    const { deleted, more } = await deleteExpiredMailRetries();
    report.mailRetry = { deleted, more };
    const summary = `Nightly e-mail clean-up: ${deleted} failed e-mail(s) older than 14 days deleted${more ? ", more left for tomorrow" : ""}`;
    if (deleted) await recordConsoleEvent(null, "nightly.mail_retry", summary, { deleted, more });
    return { summary };
  });

  await step("files", "Unused listing files", async () => {
    const files = await cleanUpListingFiles();
    report.files = files;
    const summary = files.blocked
      ? `Nightly file clean-up held back, nothing deleted: ${files.blocked}`
      : `Nightly file clean-up: ${files.deleted} unused file(s) and ${files.fingerprintsDeleted} stale photo fingerprint(s) deleted, ${files.waiting} newer than ${GRACE_DAYS} days kept${files.more ? ", more left for tomorrow" : ""}`;
    await recordConsoleEvent(null, "nightly.files", summary, { ...files });
    // A held-back run deleted nothing because its numbers looked wrong
    // (lib/cleanup-guard.ts): treat it as a failure so a person is told.
    return { summary, fail: files.blocked ? `files: clean-up held back, nothing deleted: ${files.blocked}` : null };
  });

  await step("saved_searches", "Saved-search alerts", async () => {
    const alerts = await runSavedSearchAlerts({ maxEmails: 60 });
    report.savedSearches = alerts;
    const summary = `Saved-search alerts: ${alerts.emailed} e-mailed, ${alerts.skipped} skipped, ${alerts.failed} failed (${alerts.searches} searches)${alerts.more ? ", more left for tomorrow" : ""}`;
    await recordConsoleEvent(null, "nightly.saved_searches", summary, { ...alerts });
    return { summary, fail: alerts.failed ? `saved-search alerts: ${alerts.failed} e-mail(s) failed` : null };
  });

  await step("verify_email", "E-mail confirmation reminders", async () => {
    const reminders = await runVerificationReminders({ maxEmails: 40 });
    report.verificationReminders = reminders;
    const summary = `Verification reminders: ${reminders.emailed} e-mailed, ${reminders.skipped} skipped, ${reminders.failed} failed (${reminders.candidates} unconfirmed)${reminders.more ? ", more left for tomorrow" : ""}`;
    await recordConsoleEvent(null, "nightly.verify_email", summary, { ...reminders });
    return { summary, fail: reminders.failed ? `verification reminders: ${reminders.failed} e-mail(s) failed` : null };
  });

  await step("price_drops", "Price-drop alerts", async () => {
    const priceDrops = await runPriceDropAlerts({ maxEmails: 100 });
    report.priceDrops = priceDrops;
    const summary = `Price-drop alerts: ${priceDrops.emailed} e-mailed, ${priceDrops.skipped} skipped, ${priceDrops.failed} failed (${priceDrops.drops} drop(s) across ${priceDrops.listings} live listings)`;
    await recordConsoleEvent(null, "nightly.price_drops", summary, { ...priceDrops });
    return { summary, fail: priceDrops.failed ? `price-drop alerts: ${priceDrops.failed} e-mail(s) failed` : null };
  });

  await step("ffc_reminders", "Certificate expiry reminders", async () => {
    const ffc = await runFfcReminders({ maxEmails: 40 });
    report.ffcReminders = ffc;
    const summary = `Certificate expiry reminders: ${ffc.emailed} e-mailed, ${ffc.skipped} skipped, ${ffc.failed} failed (${ffc.candidates} due of ${ffc.practitioners} verified)${ffc.more ? ", more left for tomorrow" : ""}`;
    await recordConsoleEvent(null, "nightly.ffc_reminders", summary, { ...ffc });
    return { summary, fail: ffc.failed ? `certificate reminders: ${ffc.failed} e-mail(s) failed` : null };
  });

  if (sastWeekday() === 1) {
    await step("weekly_reports", "Weekly listing reports (Mondays)", async () => {
      const weekly = await runWeeklyReports();
      report.weeklyReports = weekly;
      const summary = weekly.alreadySent
        ? `Weekly listing reports for the week of ${weekly.weekOf} were already sent`
        : `Weekly listing reports for the week of ${weekly.weekOf}: ${weekly.emailed} e-mailed, ${weekly.skipped} skipped, ${weekly.failed} failed`;
      if (!weekly.alreadySent) await recordConsoleEvent(null, "nightly.weekly_reports", summary, { ...weekly });
      return { summary, fail: weekly.failed ? `weekly reports: ${weekly.failed} e-mail(s) failed` : null };
    });
  }

  const summary = failures.length ? `Nightly jobs finished with problems: ${failures.join("; ")}` : "Nightly jobs finished";
  const ranAt = new Date();
  try {
    await recordConsoleEvent(null, "nightly.run", summary, { ms: Date.now() - started, failures, byHand: Boolean(trigger) });
    // Read by the go-live list ("Scheduled jobs") and Maintenance without an index.
    await adminDb()
      .doc(NIGHTLY_DOC)
      .set({ lastRunAt: ranAt.toISOString(), ok: failures.length === 0, failures, summary, steps, byHand: trigger ? (trigger.email ?? trigger.uid) : null });
    await settleNightlyIssues(steps, ranAt.getTime());
  } catch (error) {
    console.error("[nightly] could not record the run:", error);
  }

  // Tell a person when something failed (MAIL_ALERTS_TO; switch "Nightly job alerts").
  if (failures.length) {
    const mail = opsAlertEmail({ summary, failures, ranAt: ranAt.toISOString() });
    for (const to of alertRecipients()) {
      await sendMail({ kind: "ops_alert", to: { email: to }, ref: NIGHTLY_DOC, ...mail });
    }
  }
  return { ok: failures.length === 0, ms: Date.now() - started, failures, steps, report };
}
