import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import os from 'node:os'

vi.mock('simple-git', () => ({ simpleGit: vi.fn() }))
vi.mock('@/lib/env', () => ({ env: { CLONE_TIMEOUT: 60, MAX_REPO_SIZE_MB: 1, CLONE_BASE_DIR: os.tmpdir() } }))

import { fetchRepositoryPrivacy } from './clone'

const fetchMock = vi.fn()

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status })
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchRepositoryPrivacy', () => {
  it('reads visibility from GitHub with the user token', async () => {
    fetchMock.mockResolvedValueOnce(json({ private: true, size: 1 }))

    await expect(fetchRepositoryPrivacy('o/r', 'tok')).resolves.toBe(true)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.github.com/repos/o/r')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })

  it('falls back to an anonymous lookup when the token cannot see the repository', async () => {
    fetchMock.mockResolvedValueOnce(json({ message: 'Not Found' }, 404)).mockResolvedValueOnce(json({ private: false }))

    await expect(fetchRepositoryPrivacy('o/r', 'tok')).resolves.toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const anonymous = fetchMock.mock.calls[1][1] as RequestInit
    expect((anonymous.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it('returns null (unknown) on HTTP errors, network failures or missing fields', async () => {
    fetchMock.mockResolvedValueOnce(json({ message: 'rate limited' }, 403))
    await expect(fetchRepositoryPrivacy('o/r')).resolves.toBeNull()

    fetchMock.mockRejectedValueOnce(new Error('network down'))
    await expect(fetchRepositoryPrivacy('o/r')).resolves.toBeNull()

    fetchMock.mockResolvedValueOnce(json({ size: 1 }))
    await expect(fetchRepositoryPrivacy('o/r')).resolves.toBeNull()
  })
})
