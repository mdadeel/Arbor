import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({
  projectFindMany: vi.fn(),
  projectUpdate: vi.fn(),
  listInstalledRepositories: vi.fn(),
  analysisFindFirst: vi.fn(),
  analysisCreate: vi.fn(),
  analysisCount: vi.fn(),
  analysisDeleteMany: vi.fn(),
  resolveGitHubToken: vi.fn(),
  postCommitStatus: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findMany: hoisted.projectFindMany, update: hoisted.projectUpdate },
    analysis: {
      findFirst: hoisted.analysisFindFirst,
      create: hoisted.analysisCreate,
      count: hoisted.analysisCount,
      deleteMany: hoisted.analysisDeleteMany,
    },
  },
}))
vi.mock('@/lib/env', () => ({
  env: {
    APP_URL: 'https://arbor.example',
    GITHUB_WEBHOOK_SECRET: 'hook-secret',
  },
}))
vi.mock('./github', () => ({ resolveGitHubToken: hoisted.resolveGitHubToken }))
vi.mock('./github-app', () => ({
  isAppToken: (token: string) => token.startsWith('ghu_'),
  listInstalledRepositories: hoisted.listInstalledRepositories,
}))
vi.mock('./github-status', () => ({ postCommitStatus: hoisted.postCommitStatus }))

import {
  publishPullRequestStatus,
  queuePullRequestChecks,
  setPullRequestChecks,
} from './pull-request-checks'

const fetchMock = vi.fn()
const sha = 'a'.repeat(40)
const project = { id: 'p1', repoFullName: 'Owner/Repo' }
const turnedOn = { where: { id: 'p1' }, data: { prChecksEnabled: true } }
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
  hoisted.analysisCount.mockResolvedValue(0)
  hoisted.analysisDeleteMany.mockResolvedValue({ count: 0 })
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
      where: { repoFullName: { equals: 'Owner/Repo', mode: 'insensitive' }, status: 'active', prChecksEnabled: true },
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

  it('drops only queued scans of older commits on the same pull request', async () => {
    await queuePullRequestChecks(payload)

    expect(hoisted.analysisDeleteMany).toHaveBeenCalledWith({
      where: { projectId: 'p1', pullRequestNumber: 12, status: 'queued' },
    })
  })

  it('stops queueing when a project reaches the hourly pull request limit', async () => {
    hoisted.analysisCount.mockResolvedValue(30)

    await expect(queuePullRequestChecks(payload)).resolves.toEqual({ queued: 0, skipped: 1 })
    expect(hoisted.analysisCreate).not.toHaveBeenCalled()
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

describe('setPullRequestChecks', () => {
  it('creates a repository webhook when none matches', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 201 }))

    await setPullRequestChecks('u1', project, true)

    expect(hoisted.projectUpdate).toHaveBeenCalledWith(turnedOn)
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

    await setPullRequestChecks('u1', project, true)

    expect(hoisted.projectUpdate).toHaveBeenCalledWith(turnedOn)
    const [patchUrl, patchInit] = fetchMock.mock.calls[1]
    expect(patchUrl).toBe('https://api.github.com/repos/Owner/Repo/hooks/7')
    expect(patchInit.method).toBe('PATCH')
    expect(JSON.parse(patchInit.body).events).toEqual(['pull_request'])
  })

  it('reports GitHub errors clearly', async () => {
    fetchMock.mockResolvedValueOnce(new Response('forbidden', { status: 403 }))

    await expect(setPullRequestChecks('u1', project, true)).rejects.toThrow(/admin access/i)
    expect(hoisted.projectUpdate).not.toHaveBeenCalled()
  })

  it('requires a configured webhook secret and a GitHub token', async () => {
    vi.resetModules()
    hoisted.resolveGitHubToken.mockResolvedValueOnce({ token: null, accountId: null })

    await expect(setPullRequestChecks('u1', project, true)).rejects.toThrow(/Connect a GitHub account/i)
  })

  it('needs only an installation, not a repository webhook, with a GitHub App', async () => {
    hoisted.resolveGitHubToken.mockResolvedValue({ token: 'ghu_token', accountId: 'a1' })
    hoisted.listInstalledRepositories.mockResolvedValue([{ full_name: 'owner/repo' }])

    await setPullRequestChecks('u1', project, true)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(hoisted.projectUpdate).toHaveBeenCalledWith(turnedOn)
  })

  it.each([[null], [[{ full_name: 'owner/other' }]]])(
    'refuses when the GitHub App cannot reach the repository (%j)',
    async (installed) => {
      hoisted.resolveGitHubToken.mockResolvedValue({ token: 'ghu_token', accountId: 'a1' })
      hoisted.listInstalledRepositories.mockResolvedValue(installed)

      await expect(setPullRequestChecks('u1', project, true)).rejects.toThrow(/Give Arbor access to Owner\/Repo/)
      expect(hoisted.projectUpdate).not.toHaveBeenCalled()
    }
  )

  it('turns off without contacting GitHub', async () => {
    await setPullRequestChecks('u1', project, false)

    expect(hoisted.resolveGitHubToken).not.toHaveBeenCalled()
    expect(hoisted.projectUpdate).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { prChecksEnabled: false } })
  })
})
