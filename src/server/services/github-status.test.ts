import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { postCommitStatus } from './github-status'

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('postCommitStatus', () => {
  it('posts a commit status with the expected GitHub API request', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 201 }))

    const ok = await postCommitStatus({
      token: 'gh-token',
      repoFullName: 'owner/repo',
      sha: 'a'.repeat(40),
      state: 'success',
      description: 'Score 88/100',
      targetUrl: 'https://arbor.example/projects/demo?analysisId=a1',
    })

    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`https://api.github.com/repos/owner/repo/statuses/${'a'.repeat(40)}`)
    expect(init).toMatchObject({
      method: 'POST',
      headers: expect.objectContaining({
        Authorization: 'Bearer gh-token',
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Arbor-App',
        'Content-Type': 'application/json',
      }),
    })
    expect(JSON.parse(init.body)).toEqual({
      state: 'success',
      context: 'arbor/code-health',
      description: 'Score 88/100',
      target_url: 'https://arbor.example/projects/demo?analysisId=a1',
    })
  })

  it('truncates long descriptions and omits an empty target url', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 201 }))

    await postCommitStatus({
      token: 'gh-token',
      repoFullName: 'owner/repo',
      sha: 'b'.repeat(40),
      state: 'pending',
      description: 'x'.repeat(200),
    })

    const [, init] = fetchMock.mock.calls[0]
    const body = JSON.parse(init.body)
    expect(body.description).toHaveLength(140)
    expect(body.target_url).toBeUndefined()
  })

  it('returns false without leaking errors when GitHub fails or inputs are invalid', async () => {
    fetchMock.mockResolvedValueOnce(new Response('nope', { status: 422 }))
    await expect(
      postCommitStatus({
        token: 'gh-token',
        repoFullName: 'owner/repo',
        sha: 'c'.repeat(40),
        state: 'failure',
        description: 'failed',
      })
    ).resolves.toBe(false)

    fetchMock.mockRejectedValueOnce(new Error('network down token=gh-token'))
    await expect(
      postCommitStatus({
        token: 'gh-token',
        repoFullName: 'owner/repo',
        sha: 'd'.repeat(40),
        state: 'error',
        description: 'failed',
      })
    ).resolves.toBe(false)

    fetchMock.mockClear()
    await expect(
      postCommitStatus({
        token: 'gh-token',
        repoFullName: 'not-a-repo',
        sha: 'd'.repeat(40),
        state: 'error',
        description: 'failed',
      })
    ).resolves.toBe(false)
    await expect(
      postCommitStatus({
        token: 'gh-token',
        repoFullName: 'owner/repo',
        sha: 'nope',
        state: 'error',
        description: 'failed',
      })
    ).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
