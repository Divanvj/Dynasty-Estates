# Console part 3 (Operations) Implementation Plan

> **For agentic workers:** implemented inline in one session (owner's standing preference for this console work). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolution Center, Maintenance (site switches, tools, App Hosting rollback, nightly run-now) and two-step sign-in (enrolment, sign-in code, enforcement switch with a recovery script).

**Architecture:** Pure rules in `src/lib/*.ts` (tested in CI by `tests/console-part3.test.mjs`), server work in `src/lib/server/*` behind `consoleRoute()`, pages in `src/app/console/*` on the Aurora kit. New server-only Firestore data: `issues/{id}` and `platform_config/security`; no rules change (default deny).

**Tech Stack:** Next.js 16.4.6, React 19, Tailwind 4, firebase 12 (client TOTP MFA), firebase-admin 14, App Hosting REST API v1beta.

**Spec:** `docs/superpowers/specs/2026-12-04-console-aurora-design.md` (Resolution Center, Maintenance, Two-step sign-in, Navigation).

## Global Constraints

- No new npm dependencies (the QR code is drawn by our own encoder).
- Every console write calls `recordConsoleEvent`.
- No message text, phone numbers or e-mail addresses of members of the public in the console (POPIA). Developer and staff e-mails may show (assignees, two-step coverage).
- Status never by colour alone; `prefers-reduced-motion` respected; 375px without horizontal overflow.
- Plain words, sentence case, no jargon in copy.
- Two-step is enforced only while `platform_config/security.requireTwoStep` is true; it can be turned on only from a session that signed in with two-step; `scripts/two-step-off.mjs` turns it off with the service-account key.

## Review Focus

1. A developer who has not set up two-step when the switch is on: the console must still let them reach enrolment (not a dead end). → `/api/console/me` answers with `twoStepMissing` and the shell shows the enrolment gate.
2. An enrolled account signing in with password or Google: the sign-in page must ask for the code, not show "unexpected error". → `TwoStepRequired` handled in `src/lib/auth.ts` + login page.
3. The same error group or nightly step failing again after its issue was resolved: reopened once, never duplicated. → `mergeIncoming` tests.
4. Rolling back to a build that is not READY, does not exist, or is the live one: refused with a reason. → `rollbackRefusal` tests.
5. QR content longer than one version holds or with non-ASCII bytes: still encodes (UTF-8 byte mode, versions 1–15). → QR tests decode with OpenCV locally; CI checks format/version invariants.

---

### Task 1: Issue rules and QR encoder (pure, tested)

**Files:** Create `src/lib/issues.ts`, `src/lib/qr.ts`, `tests/console-part3.test.mjs`; modify `.github/workflows/*.yml` (add the test step).

**Produces:**
- `type IssueSource = "error" | "job" | "integrity" | "support" | "manual"`, `IssueStatus = "open" | "investigating" | "resolved" | "wont_fix"`, `IssueSeverity = "low" | "medium" | "high"`.
- `issueDocId(source, sourceRef): string` — `${source}_${fnv1a64hex(sourceRef)}`; manual issues use a random id.
- `type Incoming = { source; sourceRef; title; severity; href: string | null; seenAt: number }`.
- `mergeIncoming(existing: StoredIssue | null, incoming, now): { action: "create" | "reopen" | "touch" | "skip"; patch }` — create when none; `wont_fix` → skip; `resolved` and source in {error, job} and `seenAt > resolvedAt` → reopen with history `{change: "Happened again"}`; open/investigating → touch (lastSeenAt, title, severity only up); else skip.
- `rollbackRefusal(build, liveBuildId): string | null`.
- `encodeQr(text): boolean[][]` — byte mode, EC level M, versions 1–15, best mask by penalty.

Tests: dedup id stable and source-scoped; each mergeIncoming branch; rollback refusals; QR version for a 130-byte otpauth URL, finder patterns at the three corners, size = 17 + 4·version.

### Task 2: Resolution Center

**Files:** Create `src/lib/server/console-issues.ts`, `src/app/api/console/issues/route.ts`, `src/app/console/issues/page.tsx`; replace `src/app/console/errors/page.tsx` with a redirect; modify `console-shell.tsx` (nav, bell), `console-icons.tsx`, `_lib/types.ts`.

- `raiseIssues(items: Incoming[])` (transaction per id), `syncIssues()` (unresolved non-test error groups seen in 14 days; `support_requests` with status new; failures in `platform_config/nightly`; at most once a minute per instance), `listIssues()`, `updateIssue(id, change, caller)`, `createManualIssue(...)`.
- Resolving / reopening an error-sourced issue sets `app_error_groups/{fingerprint}.resolved`.
- API: GET (list + developers + counts, `?summary=1` for the bell), POST (manual), PATCH (status, assignee, severity, note). Notes ≤ 500 chars.
- Page: counts, filters (open / mine / all, source), issue list with expand → history, actions; Errors tab with the old error groups and "Send test error".

### Task 3: Maintenance

**Files:** Create `src/lib/server/nightly.ts` (`runNightly(trigger)` moved from the cron route, now storing per-step results in `platform_config/nightly.steps` and raising issues for failed steps and integrity findings), `src/app/api/console/maintenance/route.ts` (GET builds + nightly; POST `rollback` / `runNightly`), `src/app/console/maintenance/page.tsx` + section components; cron route calls `runNightly`; `flags` and `tools` pages redirect; integrity route raises issues.

- Rollback: POST `.../rollouts?rolloutId=console-rollback-<utc stamp>` with `{ build }`; 403 → "needs Firebase App Hosting Admin".
- Run now: confirm dialog warns that it sends that night's e-mails.

### Task 4: Two-step sign-in

**Files:** Create `src/lib/two-step.ts` (pure: `twoStepSatisfied(decoded, required)`), `src/lib/server/two-step.ts` (read switch, cached 30 s; coverage of staff/dev accounts), `src/app/api/console/security/route.ts`, `src/components/two-step-setup.tsx` (enrol with QR), `src/app/console/security/page.tsx`, `src/app/auth/two-step/page.tsx` (admins and moderators enrol here), `scripts/two-step-off.mjs`; modify `console-auth.ts`, `admin-auth.ts`, `api/console/me`, `console-shell.tsx`, `src/lib/auth.ts`, `src/app/auth/login/page.tsx`, users route + page ("Remove two-step").

### Task 5: Checks, docs, PR

lint, tsc, all unit suites, build; browser pass at 1280 and 375 signed in as the test developer (custom token); PLAN.md part 3 section; PR.
