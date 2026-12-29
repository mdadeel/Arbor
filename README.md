# Arbor: codebase architecture maps and code health reports for GitHub

[![CI](https://github.com/mdadeel/Arbor/actions/workflows/ci.yml/badge.svg)](https://github.com/mdadeel/Arbor/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

Arbor is an open-source static analysis tool that turns a GitHub repository into an architecture map, a dependency graph and a code health report. It shows how your code fits together, scores it from 0 to 100, and lists what to fix first, with the file and line for each finding.

**[Try Arbor](https://arborgit.vercel.app)** · [See all the checks](https://arborgit.vercel.app/checks) · [Run it on your computer](#run-arbor-locally) · [Use it in GitHub Actions](#use-arbor-in-github-actions)

[![Arbor home page with a codebase architecture map in which the orders and billing modules import each other](.github/arbor-codebase-architecture-map.png)](https://arborgit.vercel.app)

## What Arbor does

- **Maps your architecture.** See which modules import each other, and find circular dependencies.
- **Scores code health.** Six scores cover architecture, technical debt, performance, documentation, security and design system.
- **Finds security problems.** It looks for committed secrets, unsafe `eval`, shell and SQL calls, disabled TLS checks and vulnerable npm packages.
- **Finds technical debt.** It reports dead exports, unused dependencies, `any` types, and complex files that change often.
- **Checks pull requests.** Arbor posts a commit status that fails when a pull request adds critical findings.
- **Helps you clear pull requests.** See what blocks each one, then merge it, update its branch or re-run failed jobs.

The same code and rules always give the same results, because no AI takes part in the analysis. Only vulnerability results can change, as new advisories are published.

## Supported languages

| Language | Analysis |
| --- | --- |
| JavaScript, TypeScript (including React and Next.js) | Full syntax tree (AST) analysis with Babel |
| Python, Go | Structure: imports, functions, complexity, environment variables and log calls |
| Others | Counted and reported as not analyzed |

## What happens to your code

- Arbor clones the repository into a temporary folder and deletes it after the scan. Reports keep scores, module links and findings, not your source files.
- Projects and reports are private to the account that connected them.
- Package names and versions go to [OSV.dev](https://osv.dev) to look up known vulnerabilities. Your source code does not.
- With a GitHub App, you choose which repositories Arbor can reach.

## More features

- **Export** reports as Markdown, JSON or SARIF 2.1.0 for GitHub code scanning.
- **Share** a read-only report link, and revoke it at any time.
- **Show a score badge** in the README of a public repository.
- **Re-scan** daily or weekly, and compare a scan with the one before it.
- **Hide findings** you don't agree with, or set rules for a repository in `.arbor.json`.
- **Copy a prompt** for a finding into your own AI coding tool.
- **Ask for AI advice** with your own OpenAI or Anthropic key. It is optional, receives finding details and report summaries only, and never changes a score.

## Run Arbor locally

You need Node.js 22.12 or later, Git and a PostgreSQL database.

```bash
git clone https://github.com/mdadeel/Arbor.git
cd Arbor
npm install
cp .env.example .env
```

Fill in `DATABASE_URL`, `NEXTAUTH_SECRET` and `ENCRYPTION_SECRET` in `.env`. To sign in, also add GitHub credentials: follow [GITHUB_APP_SETUP.md](GITHUB_APP_SETUP.md) and use `http://localhost:3000/api/auth/callback/github` as the callback URL. Then create the tables and start the app:

```bash
npm run db:push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Analyze a folder from the command line

The command-line tool needs no database, account or network connection:

```bash
npm run arbor -- ../my-project
npm run arbor -- ../my-project --format sarif --out arbor.sarif --fail-on critical
```

| Option | Values |
| --- | --- |
| `--format` | `pretty`, `json`, `sarif`, `markdown` |
| `--out` | A file to write the report to |
| `--fail-on` | `none`, `warning`, `critical` |

It exits with 1 when findings reach the `--fail-on` level, and 2 for a wrong option. Vulnerable packages and frequently changed files are only checked in the web app.

## Use Arbor in GitHub Actions

Add Arbor to a workflow to check code health on every push and send findings to GitHub code scanning:

```yaml
name: Code health
on: [push, pull_request]

permissions:
  contents: read
  security-events: write

jobs:
  arbor:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: mdadeel/Arbor@main
        with:
          fail-on: critical
```

Inputs are `path` (default `.`), `fail-on` (`none`, `warning` or `critical`) and `upload-sarif` (default `true`). Outputs are `sarif-file` and `exit-code`. Uploading SARIF needs the `security-events: write` permission shown above. `@main` follows the default branch; pin a commit SHA if you want a fixed version.

## Host Arbor yourself

### Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

This starts PostgreSQL, creates the tables, runs the app and processes scans every 60 seconds. PostgreSQL is published on `127.0.0.1` only (port `POSTGRES_PORT`, default `5432`) for local tools; the app reaches it over the compose network. Replace the placeholder secrets in `.env` before exposing the app.

For a single-container deployment without the compose `migrate` service, set `ARBOR_RUN_MIGRATIONS=true` and `scripts/docker-entrypoint.sh` runs `prisma db push` before starting the app.

### Vercel

1. Set `DATABASE_URL`, `NEXTAUTH_SECRET`, `ENCRYPTION_SECRET`, `NEXTAUTH_URL`, `APP_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_APP_SLUG` and `CRON_SECRET`. Add `GITHUB_WEBHOOK_SECRET` for pull request checks.
2. For a new database, run `npx prisma db push` once. To upgrade an existing one, run the SQL files in `prisma/` instead.
3. Deploy. The build adds Git to the API routes with `scripts/bundle-git.sh`, because Vercel functions don't include it.

### Scheduled scans and pull request checks

- Scans start on their own. `GET /api/worker/process` clears anything left in the queue and starts scheduled re-scans. It needs the `CRON_SECRET` bearer token. `vercel.json` calls it daily, and `.github/workflows/analysis-cron.yml` every 5 minutes.
- Pull request checks need `GITHUB_WEBHOOK_SECRET` and the GitHub App installed on the repository. Turn them on in a project's Settings tab.
- `GET /api/health` reports whether the database is reachable.

## Environment variables

Checked at startup in `src/lib/env.ts`:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | — | PostgreSQL connection URL |
| `NEXTAUTH_SECRET` | yes | — | NextAuth session secret |
| `ENCRYPTION_SECRET` | yes | — | AES-256-GCM key for stored GitHub tokens |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | no | `""` | GitHub App (or OAuth App) credentials |
| `GITHUB_APP_SLUG` | no | `""` | Name in the GitHub App URL. Empty means the credentials belong to an OAuth App |
| `GITHUB_WEBHOOK_SECRET` | no | `""` | Shared secret for GitHub `pull_request` webhooks (empty disables PR checks) |
| `CRON_SECRET` | no | `""` | Bearer token for `/api/worker/process` |
| `APP_URL` | no | `https://arborgit.vercel.app` | Canonical absolute base URL used in share, issue and PR-status links. Set it when self-hosting |
| `CLONE_BASE_DIR` | no | `/tmp/arbor-clones` | Temporary clone directory |
| `CLONE_TIMEOUT` | no | `60` | Clone timeout (whole seconds, greater than 0) |
| `MAX_REPO_SIZE_MB` | no | `500` | Repository size limit |
| `MAX_FILES` | no | `5000` | File count limit |
| `MAX_FILE_SIZE_KB` | no | `100` | Per-file size limit |
| `MAX_PARSE_FILES` | no | `2500` | Parsed file limit |
| `ANALYSIS_TIMEOUT_MS` | no | `300000` | Analysis timeout |
| `ARBOR_RUN_MIGRATIONS` | no | `false` | Docker image only: run `prisma db push` in the entrypoint before start |

## Frequently asked questions

### Does Arbor use AI to analyze code?

No. It uses syntax tree parsing and fixed rules. The optional AI advisor only suggests fixes.

### Can Arbor analyze private repositories?

Yes. Reports stay private to your account, and private repositories never show a score on a public badge.

### Is Arbor free to use?

The code is open source under the AGPL-3.0 license, so you can run it yourself.

### How is the code health score calculated?

The overall score combines up to six scores from 0 to 100. Projects without UI components have no design system score. The [checks page](https://arborgit.vercel.app/checks) explains every rule.

## Built with

Next.js 15, React 18, TypeScript, Tailwind CSS, tRPC, PostgreSQL with Prisma, NextAuth.js, Babel and React Flow.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Before you open a pull request, run:

```bash
npm run typecheck
npm run lint
npm run test
```

Report security problems as described in [SECURITY.md](SECURITY.md), not in a public issue.

## License

[GNU Affero General Public License v3.0](LICENSE)
