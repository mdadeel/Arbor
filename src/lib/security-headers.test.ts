// @vitest-environment node
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

interface HeaderRule {
  source: string
  headers: { key: string; value: string }[]
}

async function loadConfig(): Promise<{ headers: () => Promise<HeaderRule[]>; poweredByHeader?: boolean }> {
  const url = pathToFileURL(path.resolve(__dirname, '../../next.config.mjs')).href
  const mod = (await import(url)) as { default: { headers: () => Promise<HeaderRule[]>; poweredByHeader?: boolean } }
  return mod.default
}

describe('next.config security headers', () => {
  it('applies baseline security headers to every route', async () => {
    const config = await loadConfig()
    const rules = await config.headers()
    const all = rules.find((rule) => rule.source === '/:path*')
    expect(all).toBeDefined()
    const byKey = Object.fromEntries(all!.headers.map((h) => [h.key.toLowerCase(), h.value]))
    expect(byKey['x-frame-options']).toBe('DENY')
    expect(byKey['content-security-policy']).toContain("frame-ancestors 'none'")
    expect(byKey['x-content-type-options']).toBe('nosniff')
    expect(byKey['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(byKey['permissions-policy']).toContain('camera=()')
  })

  it('does not advertise the framework in X-Powered-By', async () => {
    const config = await loadConfig()
    expect(config.poweredByHeader).toBe(false)
  })
})
