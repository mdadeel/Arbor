/**
 * Next.js instrumentation hooks. `register` runs once per server runtime start;
 * `onRequestError` receives every server-side error Next.js catches — Server
 * Components, route handlers and middleware alike.
 */

export async function register() {
  // The edge runtime has no process-level error handlers and no Rollbar Node SDK.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { enableProcessErrorCapture } = await import('@/lib/rollbar')
  enableProcessErrorCapture()
}

export async function onRequestError(
  error: unknown,
  request: { path: string; method: string; headers: Record<string, string | undefined> },
  context: { routerKind: string; routePath: string; routeType: string }
) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { redactRequestPath, reportError } = await import('@/lib/rollbar')
  reportError(error, {
    // Path and method only: headers can carry session cookies and bearer tokens,
    // and the path itself can carry a share token or an OAuth code.
    path: redactRequestPath(request.path),
    method: request.method,
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
  })
}
