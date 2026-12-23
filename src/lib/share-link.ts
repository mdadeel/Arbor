import { createHash, randomBytes } from 'node:crypto'

/** 24 random bytes encoded as base64url give a 32-character capability token. */
export const SHARE_TOKEN_BYTES = 24
const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/

export function generateShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString('base64url')
}

/** Share tokens are stored only as SHA-256 hashes so a DB read cannot reveal live links. */
export function hashShareToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export function isValidShareToken(token: string): boolean {
  return SHARE_TOKEN_PATTERN.test(token)
}

export function buildShareUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, '')}/share/${token}`
}
