// Where the server gets its Firebase Admin credentials, and what a build calls
// itself, on Vercel, Firebase App Hosting and a developer's machine.
// Run: node tests/hosting-env.test.mjs   (Node 24 strips the TypeScript types)
import assert from "node:assert/strict";

import { adminCredentialSource, buildCommitSha, buildEnvName } from "../src/lib/hosting-env.ts";

// --- adminCredentialSource -------------------------------------------------

// A key in the environment wins everywhere, so Vercel keeps working unchanged.
assert.equal(adminCredentialSource({ FIREBASE_SERVICE_ACCOUNT: '{"type":"service_account"}' }), "inline");
assert.equal(adminCredentialSource({ FIREBASE_SERVICE_ACCOUNT: "e30=", K_SERVICE: "dynasty-estates" }), "inline");
// A path to a key file is no longer read (audit item 2.12): on its own it is no
// credential, and on App Hosting the backend's own account is used instead.
assert.equal(adminCredentialSource({ FIREBASE_SERVICE_ACCOUNT_PATH: "./key.json" }), null);
assert.equal(adminCredentialSource({ FIREBASE_SERVICE_ACCOUNT_PATH: "./key.json", K_SERVICE: "dynasty-estates" }), "google-cloud");
assert.equal(adminCredentialSource({ FIREBASE_SERVICE_ACCOUNT: "e30=", FIREBASE_SERVICE_ACCOUNT_PATH: "./key.json" }), "inline");
// App Hosting runs on Cloud Run, which sets K_SERVICE: no key needed, the
// backend's own service account is used.
assert.equal(adminCredentialSource({ K_SERVICE: "dynasty-estates" }), "google-cloud");
// Declared but blank is not a key (an empty env var arrives as "").
assert.equal(adminCredentialSource({ FIREBASE_SERVICE_ACCOUNT: "   ", K_SERVICE: "dynasty-estates" }), "google-cloud");
assert.equal(adminCredentialSource({ FIREBASE_SERVICE_ACCOUNT: "", FIREBASE_SERVICE_ACCOUNT_PATH: " " }), null);
assert.equal(adminCredentialSource({ K_SERVICE: "" }), null);
// Nothing at all: no admin app, and the console says "not connected".
assert.equal(adminCredentialSource({}), null);

// --- buildEnvName ------------------------------------------------------------

assert.equal(buildEnvName({ VERCEL_ENV: "production", NODE_ENV: "production" }), "production");
assert.equal(buildEnvName({ VERCEL_ENV: "preview", NODE_ENV: "production" }), "preview");
// App Hosting gives every build and server FIREBASE_CONFIG.
assert.equal(buildEnvName({ FIREBASE_CONFIG: '{"projectId":"dynasty-estates"}', NODE_ENV: "production" }), "app-hosting");
assert.equal(buildEnvName({ NODE_ENV: "production" }), "production-build");
assert.equal(buildEnvName({ NODE_ENV: "development" }), "development");
assert.equal(buildEnvName({}), "development");

// --- buildCommitSha ------------------------------------------------------------

const SHA = "7002018dcf8a4ba105b6ed95048267716ec54ece";
assert.equal(buildCommitSha({ VERCEL_GIT_COMMIT_SHA: SHA }), SHA);
// An explicit build variable, for hosts that pass the commit some other way.
assert.equal(buildCommitSha({ BUILD_COMMIT_SHA: SHA }), SHA);
assert.equal(buildCommitSha({ VERCEL_GIT_COMMIT_SHA: " ", BUILD_COMMIT_SHA: SHA }), SHA);
// Unknown here means "ask git", never a guess.
assert.equal(buildCommitSha({}), null);

console.log("hosting-env: all checks passed");
