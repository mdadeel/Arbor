# Contributing to Arbor

Thanks for taking the time to contribute. Keep changes small, focused, and verified before opening a pull request.

## Local Setup

Requirements:

- Node.js `>= 22.12.0`
- PostgreSQL (for the web app and hosted queue; not needed for the local CLI or unit tests)

Steps:

```bash
cp .env.example .env
npm install
npm run db:push
npm run dev
```

To run the pure static analysis engine without a database or network access:

```bash
npm run arbor -- . --format pretty
```

## Required Checks

Before opening a pull request, run:

```bash
npx prisma validate
npm run typecheck
npm run lint
npm test
```

For changes that affect routing, server components, configuration, or dependencies, also run:

```bash
npm run build
```

All checks must pass with zero lint warnings (`--max-warnings 0`).

## Guidelines

- Match existing module boundaries: `src/app/` (routes and API handlers), `src/components/` (UI), `src/lib/` (shared utilities, auth, crypto, env), and `src/server/` (analysis engine, tRPC routers, services).
- Write focused Vitest tests for bug fixes and non-trivial logic.
- Do not commit secrets, `.env` files, or local editor/agent artifacts.
- Keep pull requests scoped to one logical change. Update `README.md` or relevant guides when commands, environment variables, or behavior change.
- For security issues, follow [SECURITY.md](SECURITY.md) instead of filing a public issue.
