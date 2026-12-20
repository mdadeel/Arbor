import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Verifies GitHub's `X-Hub-Signature-256` header against the raw request body.
 * Returns false when the secret is unset or anything about the header is malformed.
 */
export function verifyGitHubSignature(
  secret: string,
  payload: string,
  signatureHeader: string | null | undefined
): boolean {
  if (!secret || !signatureHeader) return false
  if (!signatureHeader.startsWith('sha256=')) return false
  const provided = signatureHeader.slice('sha256='.length)
  if (!/^[0-9a-f]{64}$/i.test(provided)) return false
  const expected = createHmac('sha256', secret).update(payload, 'utf8').digest('hex')
  const providedBuffer = Buffer.from(provided.toLowerCase(), 'hex')
  const expectedBuffer = Buffer.from(expected, 'hex')
  if (providedBuffer.length !== expectedBuffer.length) return false
  return timingSafeEqual(providedBuffer, expectedBuffer)
}
