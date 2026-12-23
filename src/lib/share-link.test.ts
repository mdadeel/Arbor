import { describe, expect, it } from 'vitest'
import {
  buildShareUrl,
  generateShareToken,
  hashShareToken,
  isValidShareToken,
} from './share-link'

describe('share link helpers', () => {
  it('generates unique, valid 32-character tokens', () => {
    const first = generateShareToken()
    const second = generateShareToken()
    expect(first).toHaveLength(32)
    expect(isValidShareToken(first)).toBe(true)
    expect(isValidShareToken(second)).toBe(true)
    expect(first).not.toBe(second)
  })

  it('hashes tokens deterministically without leaking the token', () => {
    const token = generateShareToken()
    const hash = hashShareToken(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).toBe(hashShareToken(token))
    expect(hash).not.toContain(token)
  })

  it('rejects malformed tokens', () => {
    expect(isValidShareToken('')).toBe(false)
    expect(isValidShareToken('short')).toBe(false)
    expect(isValidShareToken('a'.repeat(31))).toBe(false)
    expect(isValidShareToken('a'.repeat(33))).toBe(false)
    expect(isValidShareToken(`${'a'.repeat(31)}/`)).toBe(false)
    expect(isValidShareToken(`${'a'.repeat(31)}!`)).toBe(false)
  })

  it('builds an absolute share URL without double slashes', () => {
    const token = 'a'.repeat(32)
    expect(buildShareUrl('https://arborgit.vercel.app', token)).toBe(
      `https://arborgit.vercel.app/share/${token}`
    )
    expect(buildShareUrl('https://arborgit.vercel.app/', token)).toBe(
      `https://arborgit.vercel.app/share/${token}`
    )
  })
})
