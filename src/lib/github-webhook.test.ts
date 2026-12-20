import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyGitHubSignature } from './github-webhook'

function sign(secret: string, payload: string): string {
  return `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`
}

describe('verifyGitHubSignature', () => {
  const payload = '{"zen":"Keep it logically awesome."}'

  it('accepts a valid sha256 signature', () => {
    expect(verifyGitHubSignature('test-secret', payload, sign('test-secret', payload))).toBe(true)
  })

  it('rejects invalid, missing, wrong-prefix, or malformed signatures', () => {
    expect(verifyGitHubSignature('test-secret', payload, sign('other-secret', payload))).toBe(false)
    expect(verifyGitHubSignature('test-secret', payload, null)).toBe(false)
    expect(verifyGitHubSignature('test-secret', payload, undefined)).toBe(false)
    expect(verifyGitHubSignature('test-secret', payload, 'sha1=abc')).toBe(false)
    expect(verifyGitHubSignature('test-secret', payload, 'sha256=not-hex')).toBe(false)
    expect(verifyGitHubSignature('', payload, sign('', payload))).toBe(false)
    expect(verifyGitHubSignature('test-secret', payload, `sha256=${'a'.repeat(10)}`)).toBe(false)
  })
})
