import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({
  projectFindMany: vi.fn(),
  analysisFindFirst: vi.fn(),
  analysisCreate: vi.fn(),
  resolveGitHubToken: vi.fn(),
  postCommitStatus: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findMany: hoisted.projectFindMany },
    analysis: { findFirst: hoisted.analysisFindFirst, create: hoisted.analysisCreate },
  },
}))
vi.mock('@/lib/env', () => ({
  env: {
    APP_URL: 'https://arbor.example',
    GITHUB_WEBHOOK_SECRET: 'hook-secret',
  },
}))
vi.mock('./github', () => ({ resolveGitHubToken: hoisted.resolveGitHubToken }))
vi.mock('./github-status', () => ({ postCommitStatus: hoisted.postCommitStatus }))

import {
  ensureRepositoryWebhook,
  publishPullRequestStatus,
  queuePullRequestChecks,
} from './pull-request-checks'

const fetchMock = vi.fn()
const sha = 'a'.repeat(40)
const payload = {
  action: 'opened',
  number: 12,
  pull_request: {
    title: 'Add feature',
    head: { sha, ref: 'feature-branch' },
    base: { ref: 'main' },
  },
  repository: { full_name: 'Owner/Repo' },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  hoisted.projectFindMany.mockResolvedValue([
    { id: 'p1', slug: 'repo', userId: 'u1', defaultBranch: 'main', repoFullName: 'Owner/Repo' },
  ])
  hoisted.analysisFindFirst.mockResolvedValue(null)
  hoisted.analysisCreate.mockResolvedValue({ id: 'analysis-pr' })
  hoisted.resolveGitHubToken.mockResolvedValue({ token: 'gh-token', accountId: null })
  hoisted.postCommitStatus.mockResolvedValue(true)
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

describe('queuePullRequestChecks', () => {
  it('queues one PR analysis per matching project and posts a pending commit status', async () => {
    const result = await queuePullRequestChecks(payload)

    expect(result).toEqual({ queued: 1, skipped: 0 })
    expect(hoisted.projectFindMany).toHaveBeenCalledWith({
      where: { repoFullName: { equals: 'Owner/Repo', mode: 'insensitive' }, status: 'active' },
      select: { id: true, slug: true, userId: true, defaultBranch: true, repoFullName: true },
    })
    expect(hoisted.analysisCreate).toHaveBeenCalledWith({
      data: {
        projectId: 'p1',
        branch: 'feature-branch',
        status: 'queued',
        pullRequestNumber: 12,
        requestedCommitSha: sha,
      },
    })
    expect(hoisted.postCommitStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'gh-token',
        repoFullName: 'Owner/Repo',
        sha,
        state: 'pending',
      })
    )
    expect(hoisted.postCommitStatus.mock.calls[0][0].targetUrl).toBe(
      'https://arbor.example/projects/repo?analysisId=analysis-pr'
    )
  })

  it('skips duplicate webhook deliveries for the same PR head commit', async () => {
    hoisted.analysisFindFirst.mockResolvedValue({ id: 'existing' })

    const result = await queuePullRequestChecks(payload)

    expect(result).toEqual({ queued: 0, skipped: 1 })
    expect(hoisted.analysisCreate).not.toHaveBeenCalled()
    expect(hoisted.postCommitStatus).not.toHaveBeenCalled()
  })

  it('still queues the analysis when posting the pending status fails', async () => {
    hoisted.postCommitStatus.mockResolvedValue(false)

    await expect(queuePullRequestChecks(payload)).resolves.toEqual({ queued: 1, skipped: 0 })
    expect(hoisted.analysisCreate).toHaveBeenCalledTimes(1)
  })
})

describe('publishPullRequestStatus', () => {
  it('builds the report target URL and posts the status', async () => {
    await expect(
      publishPullRequestStatus({
        userId: 'u1',
        repoFullName: 'Owner/Repo',
        sha,
        state: 'success',
        description: 'Score 88/100',
        slug: 'repo',
        analysisId: 'analysis-1',
      })
    ).resolves.toBe(true)

    expect(hoisted.postCommitStatus).toHaveBeenCalledWith({
      token: 'gh-token',
      repoFullName: 'Owner/Repo',
      sha,
      state: 'success',
      description: 'Score 88/100',
      targetUrl: 'https://arbor.example/projects/repo?analysisId=analysis-1',
    })
  })

  it('returns false when no GitHub token is available', async () => {
    hoisted.resolveGitHubToken.mockResolvedValueOnce({ token: null, accountId: null })

    await expect(
      publishPullRequestStatus({
        userId: 'u1',
        repoFullName: 'Owner/Repo',
        sha,
        state: 'failure',
        description: 'Arbor analysis failed',
      })
    ).resolves.toBe(false)
    expect(hoisted.postCommitStatus).not.toHaveBeenCalled()
  })
})

describe('ensureRepositoryWebhook', () => {
  it('creates a repository webhook when none matches', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 201 }))

    const result = await ensureRepositoryWebhook('u1', 'Owner/Repo')

    expect(result).toEqual({ created: true, url: 'https://arbor.example/api/github/webhook' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [listUrl] = fetchMock.mock.calls[0]
    expect(listUrl).toBe('https://api.github.com/repos/Owner/Repo/hooks?per_page=100')
    const [createUrl, createInit] = fetchMock.mock.calls[1]
    expect(createUrl).toBe('https://api.github.com/repos/Owner/Repo/hooks')
    expect(createInit.method).toBe('POST')
    expect(JSON.parse(createInit.body)).toEqual({
      name: 'web',
      active: true,
      events: ['pull_request'],
      config: {
        url: 'https://arbor.example/api/github/webhook',
        content_type: 'json',
        secret: 'hook-secret',
        insecure_ssl: '0',
      },
    })
  })

  it('updates an existing matching webhook instead of creating a duplicate', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { id: 7, config: { url: 'https://arbor.example/api/github/webhook' } },
          ]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))

    const result = await ensureRepositoryWebhook('u1', 'Owner/Repo')

    expect(result).toEqual({ created: false, url: 'https://arbor.example/api/github/webhook' })
    const [patchUrl, patchInit] = fetchMock.mock.calls[1]
    expect(patchUrl).toBe('https://api.github.com/repos/Owner/Repo/hooks/7')
    expect(patchInit.method).toBe('PATCH')
    expect(JSON.parse(patchInit.body).events).toEqual(['pull_request'])
  })

  it('reports GitHub errors clearly', async () => {
    fetchMock.mockResolvedValueOnce(new Response('forbidden', { status: 403 }))

    await expect(ensureRepositoryWebhook('u1', 'Owner/Repo')).rejects.toThrow(/admin access/i)
  })

  it('requires a configured webhook secret and a GitHub token', async () => {
    vi.resetModules()
    hoisted.resolveGitHubToken.mockResolvedValueOnce({ token: null, accountId: null })

    await expect(ensureRepositoryWebhook('u1', 'Owner/Repo')).rejects.toThrow(/Connect a GitHub account/i)
  })
})
