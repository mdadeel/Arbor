import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { resolveGitHubToken } = vi.hoisted(() => ({ resolveGitHubToken: vi.fn() }))
vi.mock('./github', () => ({ resolveGitHubToken }))

import type { AccessibleProject } from './project-access'
import { getMaintainOverview, mergePullRequest, rerunFailedJobs, toCheckState } from './github-maintain'

const project = { repoFullName: 'o/r' } as AccessibleProject
const fetchMock = vi.fn()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const repository = {
  viewerPermission: 'READ',
  squashMergeAllowed: true,
  mergeCommitAllowed: false,
  rebaseMergeAllowed: true,
  issues: { totalCount: 3 },
  pullRequests: {
    totalCount: 1,
    nodes: [
      {
        number: 7, title: 'x', url: 'u', isDraft: false, updatedAt: 'now', authorAssociation: 'FIRST_TIMER',
        author: null, baseRefName: 'main', headRefName: 'x', headRefOid: 'a'.repeat(40),
        additions: 1, deletions: 0, changedFiles: 1, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null,
        commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [
          { __typename: 'CheckRun', name: 'build', status: 'COMPLETED', conclusion: 'FAILURE' },
          { __typename: 'StatusContext', context: 'arbor/code-health', state: 'PENDING' },
        ] } } } }] },
      },
    ],
  },
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  resolveGitHubToken.mockResolvedValue({ token: 't' })
})
afterEach(() => vi.unstubAllGlobals())

describe('getMaintainOverview', () => {
  it('maps permissions, merge methods, checks and deleted authors', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/graphql') ? json({ data: { repository } }) : json({ workflow_runs: [] })
    )
    const overview = await getMaintainOverview('u1', project)
    expect(overview).toMatchObject({ canWrite: false, mergeMethods: ['squash', 'rebase'], openIssues: 3, runsError: null })
    expect(overview.pullRequests[0]).toMatchObject({ author: 'ghost', firstTimeContributor: true })
    expect(overview.pullRequests[0].checks.map((check) => check.state)).toEqual(['failed', 'running'])
  })

  it('still lists pull requests when Actions cannot be read', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/graphql') ? json({ data: { repository } }) : json({ message: 'Actions disabled' }, 403)
    )
    const overview = await getMaintainOverview('u1', project)
    expect(overview.pullRequests).toHaveLength(1)
    expect(overview.runsError).toContain('Actions disabled')
  })

  it('turns a GraphQL error sent with HTTP 200 into a failure', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/graphql') ? json({ errors: [{ message: 'Could not resolve' }] }) : json({ workflow_runs: [] })
    )
    await expect(getMaintainOverview('u1', project)).rejects.toThrow('Could not resolve')
  })
})

describe('write actions', () => {
  it('merges only the commit the user reviewed', async () => {
    fetchMock.mockResolvedValueOnce(json({ sha: 'merged' }))
    await mergePullRequest('u1', project, { number: 7, headSha: 'abc', method: 'squash' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.github.com/repos/o/r/pulls/7/merge')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toEqual({ sha: 'abc', merge_method: 'squash' })
  })

  it('passes on the reason GitHub refused', async () => {
    fetchMock.mockResolvedValueOnce(json({ message: 'Head branch was modified' }, 409))
    await expect(mergePullRequest('u1', project, { number: 7, headSha: 'abc', method: 'merge' })).rejects.toThrow(
      'Head branch was modified'
    )
  })

  it('accepts the empty body GitHub returns for a re-run', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }))
    await expect(rerunFailedJobs('u1', project, 5)).resolves.toBeUndefined()
  })

  it('asks for a GitHub connection instead of calling GitHub without a token', async () => {
    resolveGitHubToken.mockResolvedValueOnce({ token: null })
    await expect(rerunFailedJobs('u1', project, 5)).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

it.each([
  ['in_progress', null, 'running'],
  ['COMPLETED', 'SUCCESS', 'passed'],
  ['completed', 'timed_out', 'failed'],
  ['completed', 'skipped', 'skipped'],
])('maps %s/%s to %s', (status, conclusion, expected) => {
  expect(toCheckState(status, conclusion)).toBe(expected)
})
