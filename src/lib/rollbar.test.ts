import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const m = vi.hoisted(() => ({
  env: { ROLLBAR_SERVER_TOKEN: '' },
  error: vi.fn(),
  configure: vi.fn(),
}))

// env.ts validates every required server variable at import, so it is mocked here as
// elsewhere in the suite. Name discovery reads process.env directly and stays real.
vi.mock('@/lib/env', () => ({ env: m.env }))
vi.mock('rollbar', () => ({
  default: class {
    error = m.error
    configure = m.configure
  },
}))

const ORIGINAL_ENV = { ...process.env }

/** The module caches its client, so each case needs a fresh module registry. */
async function loadWith(vars: { explicit?: string; processEnv?: Record<string, string> }) {
  vi.resetModules()
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('ROLLBAR_') || key.includes('ROLLBAR')) delete process.env[key]
  }
  m.env.ROLLBAR_SERVER_TOKEN = vars.explicit ?? ''
  Object.assign(process.env, vars.processEnv ?? {})
  return import('./rollbar')
}

beforeEach(() => {
  m.error.mockClear()
  m.configure.mockClear()
})

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
})

describe('reportError', () => {
  it('stays silent and does not throw when no token is configured', async () => {
    const { reportError, isErrorReportingEnabled } = await loadWith({})
    expect(isErrorReportingEnabled()).toBe(false)
    expect(() => reportError(new Error('boom'))).not.toThrow()
    expect(m.error).not.toHaveBeenCalled()
  })

  it('discovers the suffixed name the Vercel integration provisions', async () => {
    const { isErrorReportingEnabled, reportError } = await loadWith({
      processEnv: { ROLLBAR_ARBOR_SERVER_TOKEN_1797508182: 'integration-token' },
    })
    expect(isErrorReportingEnabled()).toBe(true)
    reportError(new Error('boom'))
    expect(m.error).toHaveBeenCalledTimes(1)
  })

  it('prefers an explicit token over the discovered one', async () => {
    const { isErrorReportingEnabled } = await loadWith({
      explicit: 'explicit',
      processEnv: { ROLLBAR_ARBOR_SERVER_TOKEN_1797508182: 'integration-token' },
    })
    expect(isErrorReportingEnabled()).toBe(true)
  })

  it('never adopts a client token as the server token', async () => {
    const { isErrorReportingEnabled } = await loadWith({
      processEnv: { NEXT_PUBLIC_ROLLBAR_ARBOR_CLIENT_TOKEN_1797508182: 'client-token' },
    })
    expect(isErrorReportingEnabled()).toBe(false)
  })

  it('wraps non-Error throwables and forwards context', async () => {
    const { reportError } = await loadWith({ explicit: 'explicit' })
    reportError('a string failure', { stage: 'analysis' })
    expect(m.error).toHaveBeenCalledTimes(1)
    const [reported, , context] = m.error.mock.calls[0]
    expect(reported).toBeInstanceOf(Error)
    expect((reported as Error).message).toBe('a string failure')
    expect(context).toEqual({ stage: 'analysis' })
  })

  it('swallows a failure inside the reporter itself', async () => {
    const { reportError } = await loadWith({ explicit: 'explicit' })
    m.error.mockImplementationOnce(() => {
      throw new Error('reporter is down')
    })
    expect(() => reportError(new Error('boom'))).not.toThrow()
  })
})

describe('redactRequestPath', () => {
  it('removes share tokens and query strings before reporting', async () => {
    const { redactRequestPath } = await loadWith({})
    expect(redactRequestPath('/share/abc123secret')).toBe('/share/[redacted]')
    expect(redactRequestPath('/share/abc123secret/extra')).toBe('/share/[redacted]/extra')
    expect(redactRequestPath('/api/auth/callback/github?code=xyz&state=s')).toBe('/api/auth/callback/github')
    expect(redactRequestPath('/projects/repo#tab')).toBe('/projects/repo')
    expect(redactRequestPath('/dashboard')).toBe('/dashboard')
  })
})
