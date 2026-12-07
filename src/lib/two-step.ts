/**
 * Two-step sign-in (console design 2026-12-04, part 3; tracker 1.4). Pure,
 * tested in CI (tests/console-part3.test.mjs).
 *
 * Firebase puts `firebase.sign_in_second_factor` ("totp") in the ID token
 * when the session was started with a second factor; refreshed tokens keep it.
 */
export function twoStepSatisfied(decoded: { firebase?: { sign_in_second_factor?: unknown } }, required: boolean): boolean {
  if (!required) return true;
  const factor = decoded.firebase?.sign_in_second_factor;
  return typeof factor === "string" && factor.length > 0;
}

/** Shown wherever a request is refused for want of two-step. */
export const TWO_STEP_REQUIRED_MESSAGE =
  "Two-step sign-in is required for this. Set up an authenticator app, then sign out and sign in again with your code.";
