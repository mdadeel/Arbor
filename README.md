# Arbor

Deterministic codebase architecture and health reports for GitHub repositories. Arbor parses JavaScript and TypeScript with Babel AST tooling, runs lightweight structural analysis for Python and Go, maps local imports, runs explicit static checks, and stores inspectable reports (scores, structure, dependency graph, findings) - no AI provider required and no source files retained after analysis. An optional bring-your-own-key AI advisor can add advisory fix suggestions without changing scores or findings.

## Stack

- Next.js 15 (App Router), React 18, TypeScript, Tailwind CSS
- tRPC v11 + TanStack Query + Zod
- PostgreSQL + Prisma (6 models: `User`, `Project`, `Analysis`, `GitHubAccount`, `FindingSuppression`, `AiSuggestion`)
- NextAuth.js v4 with a GitHub App (or OAuth App) for sign-in
- Babel parser/traverse for analysis, React Flow + dagre for the module graph

## Features

- GitHub sign-in and repository connection (projects are private to their owner)
- Architecture map (module import graph with circular dependency detection)
- Health scores across architecture, tech debt, performance, documentation, security, and design system
- Static findings with file/line evidence (secrets patterns, unsafe `eval`/shell/SQL calls, disabled TLS checks, undocumented env vars, unused deps, dead exports, `any` usage, accessibility, etc.)
- Multi-language coverage: full Babel AST analysis for JavaScript/TypeScript plus dependency-free structural analysis for Python and Go (imports, functions, cyclomatic complexity, environment variables, log calls); other languages are reported as not analyzed instead of silently skipped
- Optional public share links: create or revoke a read-only capability URL (`/share/<token>`) for a completed report snapshot; the random token is stored only as a SHA-256 hash, invalid/revoked links return 404, and the page is `noindex`
- Dependency vulnerability findings from OSV.dev for installed npm packages in `package-lock.json` / `npm-shrinkwrap.json` (hosted worker; only package names and versions are sent, and lookup failures surface as an analysis warning)
- Git churn × complexity hotspots from up to 100 recent commits in the temporary clone (overview card, markdown section, and `hotspot-churn-complexity` finding; read locally, no external service)
- Trust controls: glob-aware `.gitignore`, per-repo `.arbor.json`, finding suppression with restore, and scan-to-scan diffs
- Optional BYOK AI advisor (OpenAI/Anthropic) for per-finding suggestions and report action plans; keys are encrypted and write-only, only finding metadata/report summaries are sent, and AI never changes scores or findings
- Markdown, JSON, and SARIF 2.1.0 report export (SARIF for GitHub code scanning)
- Optional public SVG score badge at `GET /api/badge/[projectId]` (public repositories only; exposes only the latest completed overall score, or `n/a`; copy the Markdown snippet from the export menu)
- Pull request checks: signature-verified GitHub webhook (`POST /api/github/webhook`) analyzes PR head commits and posts an `arbor/code-health` commit status (fails when the PR adds critical findings compared with the latest default-branch report); switched on per project in the Settings tab
- Scheduled re-scans: daily or weekly schedule per project, dispatched by the existing `/api/worker/process` cron worker when due
- Local CLI (`npm run arbor -- [path]`) over the pure engine (no DB, network, OSV.dev, or AI) and a composite GitHub Action (`action.yml`) that uploads SARIF and can fail on critical or warning findings
- Security roll-up across projects on the dashboard, with file and line
- Copyable AI fix prompts per finding, per filtered list, and per blocked pull request (clipboard only)
- Pull requests tab: merge blockers, checks and workflow runs, with merge, update-branch, and re-run-failed-jobs actions; findings can be filed as GitHub issues (security findings are refused on public repositories)
- Database-backed analysis queue: requests start a scan right after the response (`after()`), and `GET /api/worker/process` drains what is left; the report page shows step-by-step progress

## Local Setup

1. Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `NEXTAUTH_SECRET`, `ENCRYPTION_SECRET`, and (optionally) `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`. Set `GITHUB_CLIENT_ID`/`SECRET` for GitHub sign-in with callback URL `http://localhost:3000/api/auth/callback/github`. A GitHub App is recommended: see [GITHUB_APP_SETUP.md](GITHUB_APP_SETUP.md).
2. Install and configure:

   ```bash
   npm install
   npm run db:push
   npm run dev
   ```

3. Scans requested in the app start on their own. To drain the queue by hand or run scheduled re-scans, call the processor with the `CRON_SECRET` bearer token:

   ```bash
   curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/worker/process
   ```

   `GET /api/health` reports database readiness. `.github/workflows/analysis-cron.yml` calls the processor every 5 minutes in hosted deployments; `vercel.json` configures a daily fallback cron. Each processor run also enqueues projects whose scheduled re-scan is due. `GET /api/badge/<projectId>` serves a cacheable SVG score badge for completed analyses (no authentication; exposes only the overall score, and `n/a` for private repositories). On Vercel, `scripts/bundle-git.sh` ships Git with the API routes because functions have none. PR checks require `GITHUB_WEBHOOK_SECRET` on the server and the GitHub App installed on the repository (with an OAuth App: a token with admin access, to create a repository webhook). Public share links are opt-in per report snapshot and can be revoked from the report at any time (the project owner remains hidden and no source files are included).

## Scripts

- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — ESLint (zero warnings)
- `npm run test` — Vitest unit tests
- `npm run analyze:local -- <dir>` - run the pure analysis engine against a local directory without a database or OSV.dev lookup
- `npm run arbor -- [analyze] [path] [options]` - local CLI: `--format pretty|json|sarif|markdown`, `--out <file>`, `--fail-on none|warning|critical` (exit 1 on threshold breach, 2 on usage error)
- `npm run build` — Prisma generate + Next.js production build

## Local CLI and GitHub Action

```bash
npm run arbor -- . --format sarif --out arbor.sarif --fail-on critical
```

The CLI runs the same deterministic engine as hosted scans against a local directory. It never calls the network, database, OSV.dev, or AI, so dependency advisories and git hotspots are not computed locally.

Use the composite action in any repository:

```yaml
- uses: actions/checkout@v4
- uses: <owner>/arbor@main
  with:
    path: '.'
    fail-on: critical      # none | warning | critical
    upload-sarif: 'true'   # requires security-events: write permission
```

The action writes a SARIF report, uploads it with `github/codeql-action/upload-sarif` (upload runs before the threshold check), and exposes `sarif-file` and `exit-code` outputs.

## Deployment

- **Vercel:** set `DATABASE_URL`, `NEXTAUTH_SECRET`, `ENCRYPTION_SECRET`, `NEXTAUTH_URL`, `APP_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_APP_SLUG`, `CRON_SECRET`, and (for PR checks) `GITHUB_WEBHOOK_SECRET`; run `npx prisma db push` against a new database once. To upgrade an existing one, run the SQL files in `prisma/` instead.
- **Docker Compose:** `cp .env.example .env && docker compose up -d --build` starts PostgreSQL, applies the Prisma schema, runs the app, and schedules the processor every 60 seconds (no Redis required).

## Environment Variables

Validated in `src/lib/env.ts`:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | — | PostgreSQL connection URL |
| `NEXTAUTH_SECRET` | yes | — | NextAuth session secret |
| `ENCRYPTION_SECRET` | yes | — | AES-256-GCM key for stored GitHub tokens |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | no | `""` | GitHub App (or OAuth App) credentials |
| `GITHUB_APP_SLUG` | no | `""` | Name in the GitHub App URL. Empty means the credentials belong to an OAuth App |
| `GITHUB_WEBHOOK_SECRET` | no | `""` | Shared secret for GitHub `pull_request` webhooks (empty disables PR checks) |
| `CRON_SECRET` | no | `""` | Bearer token for `/api/worker/process` |
| `APP_URL` | no | `https://arborgit.vercel.app` | Canonical base URL |
| `CLONE_BASE_DIR` | no | `/tmp/arbor-clones` | Temporary clone directory |
| `CLONE_TIMEOUT` | no | `60` | Clone timeout (seconds) |
| `MAX_REPO_SIZE_MB` | no | `500` | Repository size limit |
| `MAX_FILES` | no | `5000` | File count limit |
| `MAX_FILE_SIZE_KB` | no | `100` | Per-file size limit |
| `MAX_PARSE_FILES` | no | `2500` | Parsed file limit |
| `ANALYSIS_TIMEOUT_MS` | no | `300000` | Analysis timeout |
