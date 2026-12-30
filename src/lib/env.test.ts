// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

const ORIGINAL_ENV = { ...process.env }
const REQUIRED = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/arbor',
  NEXTAUTH_SECRET: 'test-only-nextauth-value',
  ENCRYPTION_SECRET: 'test-only-encryption-value',
}

async function loadEnv(vars: Record<string, string | undefined>) {
  vi.resetModules()
  for (const key of ['CLONE_TIMEOUT', 'APP_URL', ...Object.keys(REQUIRED)]) delete process.env[key]
  for (const [key, value] of Object.entries({ ...REQUIRED, ...vars })) {
    if (value !== undefined) process.env[key] = value
  }
  return import('./env')
}

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
  vi.restoreAllMocks()
})

describe('server env validation', () => {
  it('accepts the defaults', async () => {
    const { env } = await loadEnv({})
    expect(env.CLONE_TIMEOUT).toBe(60)
    expect(env.APP_URL).toMatch(/^https:\/\//)
  })

  it('rejects a non-positive or fractional clone timeout', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(loadEnv({ CLONE_TIMEOUT: '0' })).rejects.toThrow(/Invalid environment variables/)
    await expect(loadEnv({ CLONE_TIMEOUT: '1.5' })).rejects.toThrow(/Invalid environment variables/)
  })

  it('rejects an APP_URL that is not an absolute URL', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(loadEnv({ APP_URL: 'arbor.example.com' })).rejects.toThrow(/Invalid environment variables/)
    const { env } = await loadEnv({ APP_URL: 'https://arbor.example.com' })
    expect(env.APP_URL).toBe('https://arbor.example.com')
  })
})
