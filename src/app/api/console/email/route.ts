import { NextResponse } from "next/server";

import { consoleRoute, recordConsoleEvent } from "@/lib/server/console-auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { MAIL_LOG, mailSetup, resendFailedMail, sendMail } from "@/lib/server/mail";
import { testEmail } from "@/lib/server/mail-templates";
import { runSavedSearchAlerts } from "@/lib/server/saved-searches";
import { runWeeklyReports } from "@/lib/server/weekly-report";

export const dynamic = "force-dynamic";

/** E-mail set-up (never the key) and the last 50 e-mails attempted. */
export const GET = consoleRoute(async () => {
  const snapshot = await adminDb().collection(MAIL_LOG).orderBy("at", "desc").limit(50).get();
  return NextResponse.json({
    setup: mailSetup(),
    log: snapshot.docs.map((d) => ({ id: d.id, ...d.data() })),
  });
});

/**
 * Sends a test e-mail to the signed-in console user, or with { to: "alerts" }
 * to the MAIL_ALERTS_TO addresses (useful when the console account's own
 * address is not a real inbox).
 */
export const POST = consoleRoute(async (request, caller) => {
  const body = (await request.json().catch(() => ({}))) as { to?: unknown; action?: unknown; id?: unknown };

  // A failed e-mail, sent again as it was (console part 4d; lib/mail-retry.ts).
  if (body.action === "resend") {
    const id = typeof body.id === "string" && /^[A-Za-z0-9]{1,64}$/.test(body.id) ? body.id : null;
    if (!id) return NextResponse.json({ error: "Name the e-mail to resend." }, { status: 400 });
    const outcome = await resendFailedMail(id, caller.email ?? caller.uid);
    if (outcome.status === "gone") {
      return NextResponse.json({ error: "This e-mail can no longer be resent: it was already resent, is older than 14 days, or carried a one-time link." }, { status: 410 });
    }
    const { result } = outcome;
    await recordConsoleEvent(caller, "email.resend", `Resent a failed e-mail (${id}): ${result.status}`, {
      logId: id,
      status: result.status,
      detail: result.status === "sent" ? result.messageId : result.status === "skipped" ? result.reason : result.error,
    });
    return NextResponse.json({ result });
  }

  // The scheduled e-mails, run now for the console user's own account only:
  // their weekly report (their live listings) and their saved-search alerts.
  if (body.action === "weekly_report") {
    const run = await runWeeklyReports({ onlyUid: caller.uid });
    await recordConsoleEvent(caller, "email.weekly_report", `Weekly report for own listings: ${run.emailed} sent, ${run.skipped} skipped, ${run.failed} failed`, { ...run });
    return NextResponse.json({ run });
  }
  if (body.action === "saved_search_alerts") {
    const run = await runSavedSearchAlerts({ onlyUid: caller.uid, maxEmails: 1 });
    await recordConsoleEvent(caller, "email.saved_search_alerts", `Saved-search alerts for own searches: ${run.emailed} sent, ${run.skipped} skipped, ${run.failed} failed`, { ...run });
    return NextResponse.json({ run });
  }

  const setup = mailSetup();
  const recipients = body.to === "alerts" ? setup.alertsTo : caller.email ? [caller.email] : [];
  if (!recipients.length) {
    return NextResponse.json({ error: body.to === "alerts" ? "MAIL_ALERTS_TO is not set." : "This account has no e-mail address to send a test to." }, { status: 400 });
  }
  const mail = testEmail({ requestedBy: caller.email ?? caller.uid, provider: setup.provider ?? "no provider" });
  let result: Awaited<ReturnType<typeof sendMail>> = { status: "skipped", reason: "No recipient." };
  for (const to of recipients) result = await sendMail({ kind: "test", to: { email: to }, ref: "console", ...mail });
  await recordConsoleEvent(caller, "email.test", `Test e-mail to ${recipients.join(", ")}: ${result.status}`, {
    status: result.status,
    detail: result.status === "sent" ? result.messageId : result.status === "skipped" ? result.reason : result.error,
  });
  return NextResponse.json({ result });
});
