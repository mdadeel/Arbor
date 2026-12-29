import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  projectFindFirst: vi.fn(),
  projectFindUnique: vi.fn(),
  projectFindMany: vi.fn(),
  projectCreate: vi.fn(),
  projectUpdate: vi.fn(),
  projectDelete: vi.fn(),
  analysisFindFirst: vi.fn(),
  analysisCreate: vi.fn(),
  transaction: vi.fn(),
  consumeAnalysisQuota: vi.fn(),
  kickAnalysisQueue: vi.fn(),
  fetchRepositoryPrivacy: vi.fn(),
  resolveGitHubToken: vi.fn(),
  createShareLink: vi.fn(),
  revokeShareLink: vi.fn(),
  compareCompletedAnalyses: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: {
      findFirst: mocks.projectFindFirst,
      findUnique: mocks.projectFindUnique,
      findMany: mocks.projectFindMany,
      create: mocks.projectCreate,
      update: mocks.projectUpdate,
      delete: mocks.projectDelete,
    },
    analysis: { findFirst: mocks.analysisFindFirst, create: mocks.analysisCreate, findMany: vi.fn() },
    findingSuppression: { findMany: vi.fn().mockResolvedValue([]) },
    $transaction: mocks.transaction,
  },
}))
vi.mock('@/lib/env', () => ({ env: { GITHUB_WEBHOOK_SECRET: undefined } }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/server/services/quotas', () => ({ consumeAnalysisQuota: mocks.consumeAnalysisQuota }))
vi.mock('@/server/services/analysis-queue', () => ({ kickAnalysisQueue: mocks.kickAnalysisQueue }))
vi.mock('@/server/services/clone', () => ({ fetchRepositoryPrivacy: mocks.fetchRepositoryPrivacy }))
vi.mock('@/server/services/github', () => ({ resolveGitHubToken: mocks.resolveGitHubToken }))
vi.mock('@/server/services/pull-request-checks', () => ({ setPullRequestChecks: vi.fn() }))
vi.mock('@/server/services/security-overview', () => ({ getSecurityOverview: vi.fn() }))
vi.mock('@/server/services/suppressions', () => ({
  listSuppressions: vi.fn(),
  suppressFinding: vi.fn(),
  unsuppressFinding: vi.fn(),
}))
vi.mock('@/server/services/analysis-diff', () => ({ compareCompletedAnalyses: mocks.compareCompletedAnalyses }))
vi.mock('@/server/services/share-links', () => ({
  createShareLink: mocks.createShareLink,
  revokeShareLink: mocks.revokeShareLink,
}))

import { projectRouter } from './project'

const OWNER = 'user-a'
const OTHER = 'user-b'
const ownedProject = {
  id: 'p1',
  slug: 'repo',
  userId: OWNER,
  repoUrl: 'https://github.com/a/repo',
  repoFullName: 'a/repo',
  defaultBranch: 'main',
  name: 'repo',
  repoPrivate: true,
  status: 'active' as const,
}

const callerFor = (userId: string) => projectRouter.createCaller({ session: { user: { id: userId } } } as never)
const anonymous = projectRouter.createCaller({ session: null } as never)

const createInput = {
  name: 'repo',
  repoFullName: 'a/repo',
  repoUrl: 'https://github.com/a/repo',
  defaultBranch: 'main',
}

beforeEach(() => {
  vi.clearAllMocks()
  // A two-tenant store: a project is visible only to a query scoped to its owner.
  mocks.projectFindFirst.mockImplementation(async ({ where }: { where: { slug?: string; userId?: string } }) =>
    where.userId === OWNER && where.slug === ownedProject.slug ? ownedProject : null
  )
  mocks.projectFindUnique.mockResolvedValue(null)
  mocks.projectCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'new', ...data }))
  mocks.projectFindMany.mockResolvedValue([])
  mocks.analysisCreate.mockResolvedValue({ id: 'a1' })
  mocks.resolveGitHubToken.mockResolvedValue({ token: 'tok', accountId: 'acc' })
})

describe('project router authentication', () => {
  it('rejects every call without a session', async () => {
    await expect(anonymous.list()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(anonymous.create(createInput)).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(anonymous.remove({ slug: 'repo', confirmRepo: 'a/repo' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    })
    expect(mocks.projectCreate).not.toHaveBeenCalled()
    expect(mocks.projectDelete).not.toHaveBeenCalled()
  })
})

describe("project router tenant isolation (user B on user A's project)", () => {
  const other = callerFor(OTHER)

  it.each([
    ['update', () => other.update({ slug: 'repo', name: 'pwned' })],
    ['archive', () => other.archive({ slug: 'repo' })],
    ['restore', () => other.restore({ slug: 'repo' })],
    ['remove', () => other.remove({ slug: 'repo', confirmRepo: 'a/repo' })],
    ['analyze', () => other.analyze({ slug: 'repo' })],
    ['setSchedule', () => other.setSchedule({ slug: 'repo', enabled: true, cadence: 'weekly' })],
    ['scanStatus', () => other.scanStatus({ slug: 'repo' })],
    ['analysisReport', () => other.analysisReport({ slug: 'repo', analysisId: 'a1' })],
  ])('%s returns NOT_FOUND and changes nothing', async (_name, call) => {
    await expect(call()).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(mocks.projectUpdate).not.toHaveBeenCalled()
    expect(mocks.projectDelete).not.toHaveBeenCalled()
    expect(mocks.analysisCreate).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.consumeAnalysisQuota).not.toHaveBeenCalled()
    expect(mocks.analysisFindFirst).not.toHaveBeenCalled()
  })

  it('scopes every project lookup to the session user', async () => {
    await other.update({ slug: 'repo', name: 'x' }).catch(() => {})
    for (const [args] of mocks.projectFindFirst.mock.calls) {
      expect(args.where.userId).toBe(OTHER)
    }
  })

  it('passes the session user, not a client value, to share-link and compare services', async () => {
    await other.createShareLink({ slug: 'repo', analysisId: 'a1' })
    await other.revokeShareLink({ slug: 'repo', analysisId: 'a1' })
    await other.compare({ slug: 'repo', analysisId: 'a1' })
    expect(mocks.createShareLink).toHaveBeenCalledWith(OTHER, 'repo', 'a1')
    expect(mocks.revokeShareLink).toHaveBeenCalledWith(OTHER, 'repo', 'a1')
    expect(mocks.compareCompletedAnalyses).toHaveBeenCalledWith(OTHER, 'repo', 'a1')
  })

  it('lists only the session user’s projects', async () => {
    await other.list()
    expect(mocks.projectFindMany.mock.calls[0][0].where).toMatchObject({ userId: OTHER })
  })
})

describe('project router owner actions', () => {
  const owner = callerFor(OWNER)

  it('refuses to delete when the typed repository name does not match', async () => {
    await expect(owner.remove({ slug: 'repo', confirmRepo: 'a/other' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    })
    expect(mocks.projectDelete).not.toHaveBeenCalled()

    await owner.remove({ slug: 'repo', confirmRepo: 'a/repo' })
    expect(mocks.projectDelete).toHaveBeenCalledWith({ where: { id: 'p1' } })
  })

  it('does not queue a scan when the quota is exhausted', async () => {
    mocks.analysisFindFirst.mockResolvedValue(null)
    mocks.consumeAnalysisQuota.mockRejectedValueOnce(new Error('quota exceeded'))
    await expect(owner.analyze({ slug: 'repo' })).rejects.toThrow('quota exceeded')
    expect(mocks.transaction).not.toHaveBeenCalled()
  })
})

describe('project.create repository visibility', () => {
  const owner = callerFor(OWNER)

  it('stores the visibility GitHub reports and ignores the client flag', async () => {
    mocks.fetchRepositoryPrivacy.mockResolvedValue(true)

    await owner.create({ ...createInput, repoPrivate: false })

    expect(mocks.fetchRepositoryPrivacy).toHaveBeenCalledWith('a/repo', 'tok')
    expect(mocks.projectCreate.mock.calls[0][0].data.repoPrivate).toBe(true)
  })

  it('stores public when GitHub says the repository is public', async () => {
    mocks.fetchRepositoryPrivacy.mockResolvedValue(false)

    await owner.create({ ...createInput, repoPrivate: true })

    expect(mocks.projectCreate.mock.calls[0][0].data.repoPrivate).toBe(false)
  })

  it('treats unknown visibility as private and still works without a token', async () => {
    mocks.resolveGitHubToken.mockRejectedValue(new Error('decrypt failed'))
    mocks.fetchRepositoryPrivacy.mockResolvedValue(null)

    await owner.create(createInput)

    expect(mocks.fetchRepositoryPrivacy).toHaveBeenCalledWith('a/repo', undefined)
    expect(mocks.projectCreate.mock.calls[0][0].data.repoPrivate).toBe(true)
  })

  it('consumes quota before creating anything', async () => {
    mocks.consumeAnalysisQuota.mockRejectedValueOnce(new Error('quota exceeded'))
    await expect(owner.create(createInput)).rejects.toThrow('quota exceeded')
    expect(mocks.projectCreate).not.toHaveBeenCalled()
  })
})
