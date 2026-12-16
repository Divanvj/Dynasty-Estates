# Dynasty Estates: security policy

The threat model, checked against what is built, is in [THREAT_MODEL_SECURITY.md](./THREAT_MODEL_SECURITY.md) (version 2.0, 9 Dec 2026). Open risks are tracked in the Go-Live Tracker.

## Principles
- **Least privilege:** roles live in Firebase custom claims set only by server code; the console is for `developer` accounts only.
- **Never trust the client:** `firestore.rules` and `storage.rules` decide what a browser may read or write; server routes verify a revocation-checked ID token.
- **Privacy by design:** personal details are hidden in the console until "Show", and every view is recorded. People can download and delete their own data.
- **Nothing secret in git:** this repository is public. Secrets are App Hosting secrets; local work runs on the emulators (`docs/LOCAL-DEV.md`).

## Roles
- `buyer`: browse, save homes and searches, send enquiries.
- `seller`, `agent`: their own listings and the enquiries on them; agents once verified against the PPRA register.
- `moderator`: review listings, read the audit trail.
- `admin`: `/admin`, role provisioning.
- `developer`: the developer console; can switch role for testing.

## Reporting a vulnerability
Report to info@dynastyestates.co.za with "Security" in the subject and the steps to reproduce. The same address is published in `/.well-known/security.txt` (tracker 3.12). Please do not test against other people's accounts or data.
