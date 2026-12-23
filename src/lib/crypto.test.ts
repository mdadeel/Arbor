import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockEnv = vi.hoisted(() => ({
  ENCRYPTION_SECRET: 'primary-secret-at-least-32-bytes-long',
  ENCRYPTION_KEY_ID: 'v1',
  ENCRYPTION_PREVIOUS_SECRETS: '',
}))

vi.mock('@/lib/env', () => ({
  env: mockEnv,
}))

import { decrypt, encrypt } from './crypto'

function encryptLegacy(plaintext: string, secret: string): string {
  const key = createHash('sha256').update(secret).digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [iv, tag, encrypted].map((b) => b.toString('base64')).join('.')
}

describe('crypto', () => {
  beforeEach(() => {
    mockEnv.ENCRYPTION_SECRET = 'primary-secret-at-least-32-bytes-long'
    mockEnv.ENCRYPTION_KEY_ID = 'v1'
    mockEnv.ENCRYPTION_PREVIOUS_SECRETS = ''
  })

  it('encrypts with versioned enc1 format and round-trips cleanly', () => {
    const payload = encrypt('gho_example_token')
    const parts = payload.split('.')

    expect(parts).toHaveLength(5)
    expect(parts[0]).toBe('enc1')
    expect(parts[1]).toBe('v1')
    expect(decrypt(payload)).toBe('gho_example_token')
  })

  it('decrypts legacy 3-part SHA-256 payloads with the active secret', () => {
    const legacy = encryptLegacy('sk-legacy-key', mockEnv.ENCRYPTION_SECRET)

    expect(decrypt(legacy)).toBe('sk-legacy-key')
  })

  it('supports key rotation for both versioned and legacy payloads', () => {
    const oldSecret = 'old-secret-before-rotation-00000000'
    const oldVersioned = encrypt('token-v1')
    const oldLegacy = encryptLegacy('legacy-token', oldSecret)

    // First capture versioned payload encrypted with oldSecret/v1.
    mockEnv.ENCRYPTION_SECRET = oldSecret
    mockEnv.ENCRYPTION_KEY_ID = 'v1'
    const rotatedFromV1 = encrypt('token-from-old-v1')

    // Rotate active key to v2 and retain oldSecret in ENCRYPTION_PREVIOUS_SECRETS.
    mockEnv.ENCRYPTION_SECRET = 'new-secret-after-rotation-111111111'
    mockEnv.ENCRYPTION_KEY_ID = 'v2'
    mockEnv.ENCRYPTION_PREVIOUS_SECRETS = `v1:${oldSecret}`

    expect(decrypt(rotatedFromV1)).toBe('token-from-old-v1')
    expect(decrypt(oldLegacy)).toBe('legacy-token')
    expect(() => decrypt(oldVersioned)).toThrow()

    // Re-encrypting under the active key no longer depends on the previous secret.
    const reencrypted = encrypt('token-from-old-v1')
    expect(reencrypted.startsWith('enc1.v2.')).toBe(true)
    mockEnv.ENCRYPTION_PREVIOUS_SECRETS = ''
    expect(decrypt(reencrypted)).toBe('token-from-old-v1')
  })

  it('supports unlabeled previous secrets for legacy rotation', () => {
    const oldSecret = 'unlabeled-old-secret-0000000000000'
    const oldLegacy = encryptLegacy('unlabeled-value', oldSecret)

    mockEnv.ENCRYPTION_SECRET = 'brand-new-secret-11111111111111111'
    mockEnv.ENCRYPTION_KEY_ID = 'v2'
    mockEnv.ENCRYPTION_PREVIOUS_SECRETS = oldSecret

    expect(decrypt(oldLegacy)).toBe('unlabeled-value')
  })

  it('rejects tampered ciphertext, tampered auth tag, and malformed payloads', () => {
    const payload = encrypt('sensitive-value')
    const parts = payload.split('.')

    const tamperedData = Buffer.from(parts[4], 'base64')
    tamperedData[0] ^= 0xff
    const badCiphertext = [parts[0], parts[1], parts[2], parts[3], tamperedData.toString('base64')].join('.')
    expect(() => decrypt(badCiphertext)).toThrow()

    const tamperedTag = Buffer.from(parts[3], 'base64')
    tamperedTag[0] ^= 0xff
    const badTag = [parts[0], parts[1], parts[2], tamperedTag.toString('base64'), parts[4]].join('.')
    expect(() => decrypt(badTag)).toThrow()

    expect(() => decrypt('not-a-valid-payload')).toThrow('Malformed encrypted payload')
    expect(() => decrypt('enc1.v1..only.three')).toThrow('Malformed encrypted payload')
  })
})
