import Rollbar from 'rollbar'
import { env } from '@/lib/env'

/**
 * Server-side error reporting.
 *
 * The Vercel Marketplace integration provisions its token under a generated name
 * (`ROLLBAR_<PROJECT>_SERVER_TOKEN_<timestamp>`), so the name is discovered by shape
 * rather than hardcoded — re-provisioning the resource changes the suffix. An explicit
 * `ROLLBAR_SERVER_TOKEN` wins, which is what a self-hosted deployment sets.
 *
 * Only the server token is used. It carries `post_server_item` scope and must never
 * reach the browser, so it is deliberately not exposed through a `NEXT_PUBLIC_` name.
 */
const INTEGRATION_TOKEN_RE = /^ROLLBAR_[A-Z0-9_]*SERVER_TOKEN(?:_\d+)?$/

function resolveServerToken(): string {
  if (env.ROLLBAR_SERVER_TOKEN) return env.ROLLBAR_SERVER_TOKEN
  for (const [name, value] of Object.entries(process.env)) {
    if (value && INTEGRATION_TOKEN_RE.test(name)) return value
  }
  return ''
}

let client: Rollbar | null = null
let initialized = false

/** Null when no token is configured, so local and self-hosted runs stay silent. */
function getClient(): Rollbar | null {
  if (initialized) return client
  initialized = true
  const accessToken = resolveServerToken()
  if (!accessToken) return null

  client = new Rollbar({
    accessToken,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'development',
    // The process-level handlers are registered by instrumentation.ts, not here, so
    // importing this module for a one-off report never changes process behaviour.
    captureUncaught: false,
    captureUnhandledRejections: false,
    payload: {
      server: { host: process.env.VERCEL_URL ?? undefined },
      code_version: process.env.VERCEL_GIT_COMMIT_SHA ?? undefined,
    },
  })
  return client
}

export function isErrorReportingEnabled(): boolean {
  return getClient() != null
}

/**
 * A request path that is safe to send to the error tracker: the query string is
 * dropped (OAuth callbacks carry `code` and `state` there) and the share-link
 * capability token in `/share/<token>` is replaced.
 */
export function redactRequestPath(requestPath: string): string {
  const [pathname] = requestPath.split(/[?#]/, 1)
  return pathname.replace(/\/share\/[^/]+/g, '/share/[redacted]')
}

/**
 * Report a server-side error. Never throws and never rejects: a failure in the
 * reporter must not take down the request or the analysis worker it is reporting on.
 */
export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  const rollbar = getClient()
  if (!rollbar) return
  try {
    const payload = error instanceof Error ? error : new Error(String(error))
    rollbar.error(payload, undefined, context)
  } catch {
    // Reporting is best-effort by design.
  }
}

/** Registers process-level handlers. Called once from instrumentation.ts. */
export function enableProcessErrorCapture(): void {
  const rollbar = getClient()
  if (!rollbar) return
  rollbar.configure({ captureUncaught: true, captureUnhandledRejections: true })
}
