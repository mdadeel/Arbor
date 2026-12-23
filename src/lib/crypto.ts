import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'
import { env } from '@/lib/env'

const ALGO = 'aes-256-gcm'
const FORMAT_VERSION = 'enc1'
const HKDF_SALT = Buffer.from('arbor-aes-256-gcm-enc1', 'utf8')
const IV_BYTES = 12
const AUTH_TAG_BYTES = 16

interface CandidateKey {
  id?: string
  secret: string
}

function parsePreviousSecrets(raw: string): CandidateKey[] {
  if (!raw.trim()) return []
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const sep = entry.indexOf(':')
      if (sep > 0) {
        const id = entry.slice(0, sep).trim()
        const secret = entry.slice(sep + 1).trim()
        if (id && secret) return { id, secret }
      }
      return { secret: entry }
    })
}

function deriveLegacyKey(secret: string): Buffer {
  return createHash('sha256').update(secret).digest()
}

function deriveVersionedKey(secret: string, keyId: string): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'utf8'), HKDF_SALT, Buffer.from(keyId, 'utf8'), 32))
}

function activeKeyId(): string {
  return env.ENCRYPTION_KEY_ID || 'v1'
}

function decryptWithKey(key: Buffer, iv: Buffer, tag: Buffer, data: Buffer): string {
  if (iv.length !== IV_BYTES || tag.length !== AUTH_TAG_BYTES) {
    throw new Error('Malformed encrypted payload')
  }
  const decipher = createDecipheriv(ALGO, key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

export function encrypt(plaintext: string): string {
  const keyId = activeKeyId()
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGO, deriveVersionedKey(env.ENCRYPTION_SECRET, keyId), iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [FORMAT_VERSION, keyId, iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join('.')
}

export function decrypt(payload: string): string {
  const parts = payload.split('.')
  const candidates: CandidateKey[] = [
    { id: activeKeyId(), secret: env.ENCRYPTION_SECRET },
    ...parsePreviousSecrets(env.ENCRYPTION_PREVIOUS_SECRETS || ''),
  ]

  if (parts.length === 5 && parts[0] === FORMAT_VERSION) {
    const [, keyId, ivB64, tagB64, dataB64] = parts
    if (!keyId || !ivB64 || !tagB64 || !dataB64) {
      throw new Error('Malformed encrypted payload')
    }
    const iv = Buffer.from(ivB64, 'base64')
    const tag = Buffer.from(tagB64, 'base64')
    const data = Buffer.from(dataB64, 'base64')

    // Try keys labeled with the matching keyId first, then unlabeled/remaining keys.
    const ordered = [
      ...candidates.filter((c) => c.id === keyId),
      ...candidates.filter((c) => c.id !== keyId),
    ]
    let lastError: unknown
    for (const candidate of ordered) {
      try {
        return decryptWithKey(deriveVersionedKey(candidate.secret, keyId), iv, tag, data)
      } catch (err) {
        lastError = err
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Failed to decrypt payload')
  }

  // Legacy 3-part format: <iv>.<tag>.<ciphertext> encrypted with SHA-256(secret).
  if (parts.length === 3) {
    const [ivB64, tagB64, dataB64] = parts
    if (!ivB64 || !tagB64 || !dataB64) {
      throw new Error('Malformed encrypted payload')
    }
    const iv = Buffer.from(ivB64, 'base64')
    const tag = Buffer.from(tagB64, 'base64')
    const data = Buffer.from(dataB64, 'base64')

    let lastError: unknown
    for (const candidate of candidates) {
      try {
        return decryptWithKey(deriveLegacyKey(candidate.secret), iv, tag, data)
      } catch (err) {
        lastError = err
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Failed to decrypt payload')
  }

  throw new Error('Malformed encrypted payload')
}
