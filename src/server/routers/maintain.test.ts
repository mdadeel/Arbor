import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  requireAccessibleProject: vi.fn(),
  createIssue: vi.fn(),
  isRepositoryPrivate: vi.fn(),
  mergePullRequest: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ prisma: { analysis: { findFirst: mocks.findFirst } } }))
vi.mock('@/lib/env', () => ({ env: { APP_URL: 'https://arbor.example/' } }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/server/services/project-access', () => ({ requireAccessibleProject: mocks.requireAccessibleProject }))
vi.mock('@/server/services/github-maintain', () => ({
  createIssue: mocks.createIssue,
  isRepositoryPrivate: mocks.isRepositoryPrivate,
  mergePullRequest: mocks.mergePullRequest,
  getMaintainOverview: vi.fn(),
  rerunFailedJobs: vi.fn(),
  updatePullRequestBranch: vi.fn(),
}))

import { maintainRouter } from './maintain'

const caller = maintainRouter.createCaller({ session: { user: { id: 'u1' } } } as never)
const input = { slug: 'repo', analysisId: 'a1', findingId: 'f1' }
const finding = { id: 'f1', category: 'security', severity: 'critical', title: 'Leak', detail: 'd', file: 'a.ts', line: 2 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccessibleProject.mockResolvedValue({ id: 'p1', slug: 'repo' })
  mocks.findFirst.mockResolvedValue({ findings: [finding] })
  mocks.createIssue.mockResolvedValue({ url: 'u', number: 1 })
})

describe('createIssue', () => {
  it('refuses to disclose a security finding on a public repository', async () => {
    mocks.isRepositoryPrivate.mockResolvedValue(false)
    await expect(caller.createIssue(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    expect(mocks.createIssue).not.toHaveBeenCalled()
  })

  it('creates it on a private repository with the location and report link', async () => {
    mocks.isRepositoryPrivate.mockResolvedValue(true)
    await caller.createIssue(input)
    const issue = mocks.createIssue.mock.calls[0][2]
    expect(issue.title).toBe('[Arbor] Leak')
    expect(issue.body).toContain('`a.ts:2`')
    expect(issue.body).toContain('https://arbor.example/projects/repo?tab=findings')
  })

  it('looks the finding up in a report of the same project', async () => {
    mocks.findFirst.mockResolvedValue(null)
    await expect(caller.createIssue(input)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({ id: 'a1', projectId: 'p1' })
  })
})

it('does not merge in a project the user cannot access', async () => {
  mocks.requireAccessibleProject.mockRejectedValue(new Error('not found'))
  await expect(
    caller.merge({ slug: 'x', number: 1, headSha: 'a'.repeat(40), method: 'squash' })
  ).rejects.toThrow('not found')
  expect(mocks.mergePullRequest).not.toHaveBeenCalled()
})
