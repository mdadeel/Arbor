# Security Policy

## Reporting a Vulnerability

Do not open a public GitHub issue for security vulnerabilities.

Instead, report suspected issues privately through GitHub Security Advisories on this repository (`Security` tab -> `Report a vulnerability`). Include:

- A clear description of the issue and affected file paths or endpoints.
- Steps to reproduce or a minimal proof of concept.
- Potential impact (for example, unauthorized data access, secret exposure, or denial of service).

You will receive an acknowledgment once the report is reviewed, and fixes will be coordinated before public disclosure.

## Security Model Notes

- **Authentication:** Sign-in uses GitHub through NextAuth.js. Users are matched strictly by immutable `githubId`; conflicting emails are rejected rather than merged.
- **GitHub access:** With a GitHub App (`GITHUB_APP_SLUG` set), users choose the repositories, tokens expire after 8 hours, and Arbor acts only as the signed-in user, so it cannot exceed that user's access. Without it, Arbor uses an OAuth App with the broad `read:user user:email repo` scopes. For local analysis with no GitHub access, use the CLI (`npm run arbor -- [path]`).
- **Stored credentials:** GitHub access and refresh tokens and optional BYOK AI provider keys are encrypted at rest with AES-256-GCM (`src/lib/crypto.ts`) using versioned `enc1` payloads derived via HKDF-SHA256. Legacy 3-part SHA-256 payloads remain readable during key rotation via `ENCRYPTION_PREVIOUS_SECRETS`.
- **Source retention:** Hosted analysis clones repositories into a temporary directory (`CLONE_BASE_DIR`) and deletes the clone in cleanup after analysis completes.
- **Optional BYOK AI:** AI suggestions are disabled unless the user configures a key. Only finding metadata and report summaries are sent to the configured provider; AI output never modifies deterministic scores or findings.
- **Webhooks and cron endpoints:** `POST /api/github/webhook` verifies HMAC-SHA256 signatures over the raw body with a 1 MiB payload cap. `GET /api/worker/process` requires `Authorization: Bearer <CRON_SECRET>` using constant-time comparison and is disabled when `CRON_SECRET` is unset.

## Secrets and Local Setup

Never commit `.env`, API keys, OAuth client secrets, webhook secrets, or database credentials. Use `.env.example` as a template and generate strong random values for `NEXTAUTH_SECRET`, `ENCRYPTION_SECRET`, and `CRON_SECRET`.

## Supported Versions

Only the latest commit on the active development branch receives security fixes.
