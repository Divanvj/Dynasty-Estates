import { applicationDefault, cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getSecurityRules } from "firebase-admin/security-rules";
import "server-only";

import { adminCredentialSource } from "@/lib/hosting-env";

/**
 * The Admin SDK, for server route handlers only (the developer console and the
 * telemetry endpoints). It bypasses Firestore rules entirely, so every route that
 * uses it must decide for itself who may call it — see console-auth.ts.
 *
 * Credentials, in order (adminCredentialSource in lib/hosting-env.ts):
 *   FIREBASE_SERVICE_ACCOUNT  the key JSON itself, raw or base64, wherever a key
 *                             is needed (`node scripts/key-to-env.mjs <key.json>`
 *                             prints the .env.local line)
 *   neither, on Firebase App Hosting: the backend's own service account
 *   (Application Default Credentials), so no key is stored anywhere
 * A key *file* named by a path in the environment (FIREBASE_SERVICE_ACCOUNT_PATH)
 * is no longer read: the bundler then packed the whole project folder into every
 * server function, since it could not tell which file was meant (audit item
 * 2.12). The scripts in scripts/ still take --key <file>.
 *
 * Nothing is thrown at import time. A deployment without a key still serves the
 * site; the console reports "not connected" instead of a 500 on every page.
 */

export const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "dynasty-estates";

type KeyFile = ServiceAccount & { project_id?: string; client_email?: string; private_key?: string };

function readServiceAccount(): KeyFile | null {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!inline) return null;
  const json = inline.startsWith("{") ? inline : Buffer.from(inline, "base64").toString("utf8");
  return JSON.parse(json) as KeyFile;
}

let cached: App | null | undefined;
let configError: string | null = null;

/** The admin app, or null when no credentials are available or the key is unreadable. */
export function adminApp(): App | null {
  if (cached !== undefined) return cached;
  const name = "dynasty-console";
  try {
    if (getApps().some((a) => a.name === name)) {
      cached = getApp(name);
      return cached;
    }
    const source = adminCredentialSource(process.env);
    if (source === "google-cloud") {
      cached = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID }, name);
      return cached;
    }
    const key = source ? readServiceAccount() : null;
    // On the local emulators only a throwaway demo- key may be used, so no
    // server call can reach the live project (tracker 2.1; scripts/dev-emulators.mjs makes the key).
    if (key && process.env.NEXT_PUBLIC_USE_EMULATORS === "1" && !String(key.project_id ?? "").startsWith("demo-")) {
      configError = "Running on the emulators with a live key: start with npm run dev:emulators, which supplies a demo- key.";
      cached = null;
      return null;
    }
    if (!key) {
      configError = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
        ? "FIREBASE_SERVICE_ACCOUNT_PATH is no longer read. Put the key itself in FIREBASE_SERVICE_ACCOUNT (node scripts/key-to-env.mjs <key.json> prints the line)."
        : "No admin credentials. Set FIREBASE_SERVICE_ACCOUNT (the key JSON, raw or base64); on Firebase App Hosting the backend's own service account is used.";
      cached = null;
      return null;
    }
    cached = initializeApp(
      {
        credential: cert({
          projectId: key.project_id ?? key.projectId,
          clientEmail: key.client_email ?? key.clientEmail,
          privateKey: (key.private_key ?? key.privateKey)?.replace(/\\n/g, "\n"),
        }),
        projectId: key.project_id ?? PROJECT_ID,
      },
      name,
    );
  } catch (error) {
    configError = `Admin credentials could not be read: ${error instanceof Error ? error.message : String(error)}`;
    cached = null;
  }
  return cached;
}

export function adminConfigError(): string | null {
  adminApp();
  return configError;
}

export class AdminUnavailableError extends Error {
  constructor() {
    super(adminConfigError() ?? "Admin SDK unavailable.");
    this.name = "AdminUnavailableError";
  }
}

function requireApp(): App {
  const app = adminApp();
  if (!app) throw new AdminUnavailableError();
  return app;
}

export const adminAuth = () => getAuth(requireApp());
export const adminDb = () => getFirestore(requireApp());
// Every service must be bound to the named app: the no-argument getters look
// for the default app, which this module never creates.
export const adminRules = () => getSecurityRules(requireApp());

/** An OAuth token for Google REST APIs the Admin SDK does not wrap. */
export async function googleAccessToken(): Promise<string> {
  const credential = requireApp().options.credential;
  if (!credential) throw new AdminUnavailableError();
  return (await credential.getAccessToken()).access_token;
}

/** GET a Google REST API with the service account. Never throws on HTTP status. */
export async function googleApi<T = unknown>(
  url: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null; error: string | null }> {
  try {
    const token = await googleAccessToken();
    const response = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
      cache: "no-store",
    });
    const text = await response.text();
    const data = text ? (JSON.parse(text) as T) : null;
    const error = response.ok
      ? null
      : ((data as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${response.status}`);
    return { ok: response.ok, status: response.status, data, error };
  } catch (error) {
    return { ok: false, status: 0, data: null, error: error instanceof Error ? error.message : String(error) };
  }
}
