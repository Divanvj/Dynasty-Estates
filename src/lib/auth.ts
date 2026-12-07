import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  getMultiFactorResolver,
  GoogleAuthProvider,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  TotpMultiFactorGenerator,
  updateProfile,
  type ConfirmationResult,
  type MultiFactorError,
  type MultiFactorResolver,
  type User,
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

import { auth, db, isFirebaseConfigured } from "./firebase";
import { requestVerificationEmail } from "./email-verification-client";
import { clearRecentlyViewed } from "./recently-viewed";
import { setActiveUserRole, setDeveloperAccount, type UserRole as PersonaRole } from "./use-user-role";

import { useSyncExternalStore } from "react";

export const DEMO_SESSION_KEY = "dynasty_demo_session";
export const DEMO_AUTH_EVENT = "dynasty_demo_auth_change";

export type DemoSessionUser = {
  uid: string;
  email: string;
  displayName: string;
  role: PersonaRole;
};

export function getDemoSession(): DemoSessionUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DEMO_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setDemoSession(user: DemoSessionUser | null): void {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(DEMO_SESSION_KEY);
    }
  } catch {
    // Continue if storage restricted
  }
  window.dispatchEvent(new CustomEvent(DEMO_AUTH_EVENT, { detail: user }));
  window.dispatchEvent(new Event("storage"));
}

function subscribeDemoSession(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DEMO_AUTH_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(DEMO_AUTH_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

let cachedDemoSnapshot: DemoSessionUser | null = null;
let cachedRaw: string | null = null;

function getDemoSessionSnapshot(): DemoSessionUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DEMO_SESSION_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedDemoSnapshot = raw ? JSON.parse(raw) : null;
    }
    return cachedDemoSnapshot;
  } catch {
    return null;
  }
}

function getServerDemoSnapshot(): DemoSessionUser | null {
  return null;
}

export function useDemoSession(): DemoSessionUser | null {
  return useSyncExternalStore(subscribeDemoSession, getDemoSessionSnapshot, getServerDemoSnapshot);
}

export type UserRole =
  | "buyer"
  | "renter"
  | "seller"
  | "landlord"
  | "agent"
  | "agency_admin"
  | "moderator"
  | "admin"
  | "developer";

const ROLE_TO_PERSONA: Record<string, PersonaRole> = {
  buyer: "Buyer",
  renter: "Buyer",
  seller: "Seller",
  landlord: "Seller",
  agent: "Agent",
  agency_admin: "Admin",
  admin: "Admin",
  // Its own persona since item 1.3: a moderator reviews listings and nothing
  // else, so it must not be shown the admin screens the rules would refuse.
  moderator: "Moderator",
  developer: "Developer",
};

const ROLE_LANDING: Record<PersonaRole, string> = {
  Buyer: "/search",
  Seller: "/seller/portal",
  Agent: "/agent/dashboard",
  Admin: "/admin",
  Moderator: "/admin/moderation",
  Developer: "/console",
};

/** Where a freshly signed-in user should land, based on their role. */
export function roleLandingPath(role: PersonaRole): string {
  return ROLE_LANDING[role];
}

/** Maps a stored domain role onto one of the four UI personas. */
export function toPersonaRole(role: string | null | undefined): PersonaRole {
  if (!role) return "Buyer";
  return ROLE_TO_PERSONA[role.toLowerCase()] ?? "Buyer";
}

/**
 * Resolves the role for a signed-in Firebase user.
 *
 * The custom claim on the ID token is the source of truth: `firestore.rules`
 * authorises against `request.auth.token.role`, and a claim cannot be forged by
 * the client. The `users/{uid}` document is only a mirror for display, so it is
 * used as a fallback for accounts that have not been stamped with a claim yet
 * (for example a brand-new Google sign-in, which defaults to Buyer).
 *
 * Claims are baked into the ID token, so a role changed server-side is not
 * visible until the token refreshes; pass forceRefresh to pick it up at once.
 */
export async function resolveUserRole(user: User, forceRefresh = false): Promise<PersonaRole> {
  return (await resolveAccount(user, forceRefresh)).role;
}

/**
 * The role plus whether this is a developer account. A developer testing the
 * site as another role carries that role in `role` (what the rules enforce) and
 * keeps `developer: true`, which is what shows the role switcher.
 */
export async function resolveAccount(
  user: User,
  forceRefresh = false,
): Promise<{ role: PersonaRole; developer: boolean }> {
  try {
    const { claims } = await user.getIdTokenResult(forceRefresh);
    const developer = claims.developer === true || claims.role === "developer";
    if (typeof claims.role === "string" && claims.role) {
      return { role: toPersonaRole(claims.role), developer };
    }
  } catch {
    // Fall through to the profile document.
  }

  const profile = await getUserProfile(user.uid);
  return { role: toPersonaRole(profile?.role), developer: false };
}

/**
 * Switches a developer account into another role for testing (or back to
 * "developer"), then refreshes the ID token so Firestore and the UI use the new
 * role at once. Returns the persona and the page to land on.
 */
export async function switchTestRole(
  user: User,
  role: "buyer" | "seller" | "agent" | "moderator" | "admin" | "developer",
): Promise<{ role: PersonaRole; landing: string }> {
  const token = await user.getIdToken();
  const response = await fetch("/api/console/test-role", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    throw new Error(body?.error ?? `Could not switch role (HTTP ${response.status}).`);
  }
  const account = await resolveAccount(user, true);
  setActiveUserRole(account.role);
  setDeveloperAccount(account.developer);
  return { role: account.role, landing: roleLandingPath(account.role) };
}

export type UserProfile = {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: UserRole;
  phone?: string;
  agencyName?: string;
  isVerified?: boolean;
  createdAt: string;
  lastSignInAt?: string;
};

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!isFirebaseConfigured || !db) return null;

  try {
    const userDoc = await getDoc(doc(db, "users", uid));
    if (!userDoc.exists()) return null;
    const data = userDoc.data();
    return {
      uid,
      email: data.email ?? null,
      displayName: data.displayName ?? null,
      role: (data.role as UserRole) ?? "buyer",
      phone: data.phone ?? undefined,
      agencyName: data.agencyName ?? undefined,
      isVerified: Boolean(data.isVerified),
      createdAt: data.createdAt ?? new Date().toISOString(),
      lastSignInAt: data.lastSignInAt ?? undefined,
    };
  } catch {
    return null;
  }
}

export async function updateUserRole(uid: string, role: UserRole): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase database is not configured.");
  }

  await updateDoc(doc(db, "users", uid), {
    role,
    updatedAt: new Date().toISOString(),
  });
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName: string,
  role: UserRole = "buyer",
) {
  if (!isFirebaseConfigured || !auth) {
    throw new Error("Firebase authentication is not configured.");
  }

  const userCredential = await createUserWithEmailAndPassword(auth, email, password);

  if (fullName) {
    await updateProfile(userCredential.user, { displayName: fullName });
  }

  if (db) {
    await setDoc(
      doc(db, "users", userCredential.user.uid),
      {
        uid: userCredential.user.uid,
        email: userCredential.user.email,
        displayName: fullName,
        role,
        isVerified: false,
        createdAt: new Date().toISOString(),
      },
      { merge: true },
    );
  }

  // Ask the server to e-mail a link to confirm the address (S1-6). Not
  // awaited: the account exists either way, and the banner on every page
  // offers to send it again.
  void requestVerificationEmail("signup");

  return userCredential.user;
}

export async function signInWithEmail(email: string, password: string) {
  // There is no offline sign-in. The old demo shim checked four shared test
  // passwords shipped in the client bundle; those accounts are retired, and
  // testing now uses developer accounts that switch role (switchTestRole).
  if (!isFirebaseConfigured || !auth) {
    throw new Error("Firebase authentication is not configured. Add your Firebase settings to .env.local.");
  }

  let userCredential;
  try {
    userCredential = await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    throw asTwoStepRequired(error, afterEmailSignIn) ?? error;
  }
  return afterEmailSignIn(userCredential.user);
}

/** What signing in with e-mail and password does once Firebase has accepted it (and any two-step code). */
async function afterEmailSignIn(user: User) {
  const userCredential = { user };
  if (db) {
    await setDoc(
      doc(db, "users", userCredential.user.uid),
      {
        lastSignInAt: new Date().toISOString(),
      },
      { merge: true },
    );
  }

  // Force a token refresh so a role claim set since the last sign-in is picked
  // up immediately, then land the user in the workspace for that role.
  const { role, developer } = await resolveAccount(userCredential.user, true);
  setActiveUserRole(role);
  setDeveloperAccount(developer);

  return {
    uid: userCredential.user.uid,
    email: userCredential.user.email,
    displayName: userCredential.user.displayName,
    role,
    initialPath: roleLandingPath(role),
  };
}

export async function signOutUser(): Promise<void> {
  setDemoSession(null);
  // The spotlight's "Recently viewed" is kept in this browser; on a shared
  // device the next person to sign in should not see what this one looked at.
  clearRecentlyViewed();
  setActiveUserRole("Buyer");
  setDeveloperAccount(false);

  if (auth) {
    try {
      await signOut(auth);
    } catch {
      // Continue if not signed in with Firebase
    }
  }
}

export async function sendPasswordReset(email: string) {
  if (!isFirebaseConfigured || !auth) {
    throw new Error("Firebase authentication is not configured. Please add your Firebase configuration to .env.local.");
  }

  await sendPasswordResetEmail(auth, email);
}

export async function signInWithGoogle(defaultRole: UserRole = "buyer") {
  if (!isFirebaseConfigured || !auth) {
    throw new Error(
      "Firebase authentication is not configured. Please add your Firebase credentials to .env.local to enable Google Sign-In."
    );
  }

  // The resolver is passed here rather than set on Auth, so the sign-in
  // iframe and gapi load on this click and not on every page (lib/firebase.ts).
  let userCredential;
  try {
    userCredential = await signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
  } catch (error) {
    throw asTwoStepRequired(error, (user) => afterGoogleSignIn(user, defaultRole)) ?? error;
  }
  return afterGoogleSignIn(userCredential.user, defaultRole);
}

async function afterGoogleSignIn(user: User, defaultRole: UserRole) {
  const userCredential = { user };
  if (db) {
    const userDoc = await getDoc(doc(db, "users", userCredential.user.uid));
    const existingData = userDoc.exists() ? userDoc.data() : null;

    await setDoc(
      doc(db, "users", userCredential.user.uid),
      {
        uid: userCredential.user.uid,
        email: userCredential.user.email,
        displayName: userCredential.user.displayName,
        role: existingData?.role ?? defaultRole,
        isVerified: existingData?.isVerified ?? false,
        lastSignInAt: new Date().toISOString(),
        ...(existingData ? {} : { createdAt: new Date().toISOString() }),
      },
      { merge: true },
    );
  }

  return userCredential.user;
}

/**
 * Two-step sign-in (console design part 3, tracker 1.4). An account with an
 * authenticator app gets "auth/multi-factor-auth-required" from the first
 * step; the sign-in page then asks for the 6-digit code and calls
 * completeTwoStepSignIn, which finishes the same way the first method would.
 */
export class TwoStepRequiredError<T = unknown> extends Error {
  constructor(
    public resolver: MultiFactorResolver,
    public finish: (user: User) => Promise<T>,
  ) {
    super("Enter the code from your authenticator app.");
    this.name = "TwoStepRequiredError";
  }
}

function asTwoStepRequired<T>(error: unknown, finish: (user: User) => Promise<T>): TwoStepRequiredError<T> | null {
  if (!auth || (error as { code?: string } | null)?.code !== "auth/multi-factor-auth-required") return null;
  return new TwoStepRequiredError(getMultiFactorResolver(auth, error as MultiFactorError), finish);
}

export async function completeTwoStepSignIn<T>(pending: TwoStepRequiredError<T>, code: string): Promise<T> {
  const hint = pending.resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) {
    throw new Error("This account's second step is not an authenticator app, which this site does not support. Ask a developer to reset it.");
  }
  const assertion = TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code.replace(/\s/g, ""));
  const credential = await pending.resolver.resolveSignIn(assertion);
  return pending.finish(credential.user);
}

/**
 * Phone sign-in is a two-step flow. Step one needs a reCAPTCHA verifier bound to
 * a DOM node; "invisible" solves itself unless Firebase decides to challenge.
 *
 * The verifier must be torn down (`clear()`) before a retry, otherwise the
 * container keeps a spent widget and the next send silently fails.
 */
export function createPhoneRecaptcha(containerId: string): RecaptchaVerifier {
  if (!isFirebaseConfigured || !auth) {
    throw new Error("Firebase authentication is not configured. Add your Firebase keys to .env.local.");
  }

  return new RecaptchaVerifier(auth, containerId, { size: "invisible" });
}

/** Step one: send the SMS. Returns the handle needed to confirm the code. */
export async function startPhoneSignIn(
  phoneNumber: string,
  verifier: RecaptchaVerifier,
): Promise<ConfirmationResult> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error("Firebase authentication is not configured. Add your Firebase keys to .env.local.");
  }

  // Firebase requires E.164. South African numbers are the common case here, so
  // accept the local 0XXXXXXXXX form and normalise it rather than rejecting it.
  const trimmed = phoneNumber.replace(/[\s()-]/g, "");
  const e164 = trimmed.startsWith("+")
    ? trimmed
    : trimmed.startsWith("0")
      ? `+27${trimmed.slice(1)}`
      : `+${trimmed}`;

  return signInWithPhoneNumber(auth, e164, verifier);
}

/** Step two: exchange the SMS code for a session. */
export async function confirmPhoneSignIn(confirmation: ConfirmationResult, code: string) {
  const credential = await confirmation.confirm(code);

  if (db) {
    const ref = doc(db, "users", credential.user.uid);
    const existing = await getDoc(ref);
    await setDoc(
      ref,
      {
        uid: credential.user.uid,
        phone: credential.user.phoneNumber,
        email: credential.user.email,
        displayName: credential.user.displayName ?? credential.user.phoneNumber,
        // Role is only seeded here; the custom claim remains the source of truth.
        role: existing.exists() ? (existing.data().role ?? "buyer") : "buyer",
        lastSignInAt: new Date().toISOString(),
        ...(existing.exists() ? {} : { createdAt: new Date().toISOString(), isVerified: false }),
      },
      { merge: true },
    );
  }

  return credential.user;
}

export function getFirebaseAuthErrorMessage(error: unknown): string {
  if (typeof error !== "object" || !error) return "An unexpected error occurred.";
  const err = error as { code?: string; message?: string };
  switch (err.code) {
    case "auth/invalid-email":
      return "Please enter a valid e-mail address.";
    case "auth/user-disabled":
      return "This account has been disabled. Please contact support.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect e-mail or password. Please try again.";
    case "auth/email-already-in-use":
      return "An account with this e-mail already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password is too weak. Please use at least 6 characters with letters and numbers.";
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before completing.";
    case "auth/cancelled-popup-request":
      return "Authentication was cancelled.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Please allow popups for this site.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized for OAuth operations. Please add this domain to Authorized Domains in the Firebase Console.";
    case "auth/network-request-failed":
      return "Network error. Please check your internet connection and try again.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a moment before trying again.";
    case "auth/invalid-phone-number":
      return "Enter a valid phone number, for example 082 123 4567 or +27821234567.";
    case "auth/missing-phone-number":
      return "Please enter your phone number.";
    case "auth/invalid-verification-code":
      return "That code is not right. Check it and try again (for an authenticator app, use the newest code).";
    case "auth/multi-factor-auth-required":
      return "Enter the code from your authenticator app.";
    case "auth/invalid-multi-factor-session":
    case "auth/multi-factor-info-not-found":
      return "That sign-in took too long. Start again with your e-mail and password.";
    case "auth/requires-recent-login":
      return "For your safety, sign out and sign in again, then try this within five minutes.";
    case "auth/unsupported-first-factor":
      return "Two-step sign-in works with accounts that sign in with e-mail and password or Google. Sign out and sign in that way, then set it up.";
    case "auth/unverified-email":
      return "Confirm your e-mail address first (use the link we e-mailed you), then set up two-step sign-in.";
    case "auth/code-expired":
      return "That verification code has expired. Request a new one.";
    case "auth/quota-exceeded":
      return "The SMS quota for this project has been exceeded. Please try again later.";
    case "auth/captcha-check-failed":
      return "reCAPTCHA verification failed. Reload the page and try again.";
    case "auth/operation-not-allowed":
      return "This sign-in method is not enabled for this Firebase project.";
    default:
      return err.message ?? "Authentication failed. Please try again.";
  }
}

