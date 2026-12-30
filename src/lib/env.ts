import { createEnv } from '@t3-oss/env-nextjs'
import { z } from 'zod'

export const env = createEnv({
  server: {
    DATABASE_URL: z.string().url(),
    NEXTAUTH_SECRET: z.string().min(1),
    GITHUB_CLIENT_ID: z.string().default(''),
    GITHUB_CLIENT_SECRET: z.string().default(''),
    GITHUB_WEBHOOK_SECRET: z.string().default(''),
    // Set when the client id and secret belong to a GitHub App; empty means an OAuth App.
    GITHUB_APP_SLUG: z.string().default(''),
    ENCRYPTION_SECRET: z.string().min(1),
    // Optional key rotation settings. Leave unset for existing single-key deployments.
    ENCRYPTION_KEY_ID: z.string().regex(/^[a-zA-Z0-9_-]+$/).default('v1'),
    ENCRYPTION_PREVIOUS_SECRETS: z.string().default(''),
    CLONE_BASE_DIR: z.string().default('/tmp/arbor-clones'),
    CLONE_TIMEOUT: z.coerce.number().int().positive().default(60),
    MAX_REPO_SIZE_MB: z.coerce.number().int().positive().default(500),
    MAX_FILES: z.coerce.number().int().positive().default(5000),
    MAX_FILE_SIZE_KB: z.coerce.number().int().positive().default(100),
    MAX_PARSE_FILES: z.coerce.number().int().positive().default(2500),
    ANALYSIS_TIMEOUT_MS: z.coerce.number().int().positive().default(300000),
    APP_URL: z.string().url().default('https://arborgit.vercel.app'),
    CRON_SECRET: z.string().default(''),
    // Optional. The Vercel Rollbar integration injects its own suffixed name, which
    // src/lib/rollbar.ts discovers; set this explicitly when self-hosting.
    ROLLBAR_SERVER_TOKEN: z.string().default(''),
  },
  client: {},
  experimental__runtimeEnv: {
    ...process.env,
  },
})

export const githubConfigured = Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET)
