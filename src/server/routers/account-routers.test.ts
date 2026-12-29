import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  github: {
    listUserRepos: vi.fn(),
    listUserAccounts: vi.fn(),
    addGitHubAccount: vi.fn(),
    removeGitHubAccount: vi.fn(),
    setDefaultGitHubAccount: vi.fn(),
    checkAccountHealth: vi.fn(),
  },
  ai: {
    findingSuggestion: vi.fn(),
    getAiSettings: vi.fn(),
    reportPlan: vi.fn(),
    saveAiSettings: vi.fn(),
    testAiConnection: vi.fn(),
  },
  deleteMany: vi.fn(),
  userUpdate: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  prisma: { gitHubAccount: { deleteMany: mocks.deleteMany }, user: { update: mocks.userUpdate } },
}))
vi.mock('@/server/services/github', () => mocks.github)
vi.mock('@/server/services/github-app', () => ({ appInstallUrl: vi.fn(() => null) }))
vi.mock('@/server/services/ai', () => mocks.ai)

import { aiRouter } from './ai'
import { githubRouter } from './github'

const session = (id: string) => ({ session: { user: { id } } }) as never
const anonymous = { session: null } as never

beforeEach(() => {
  vi.clearAllMocks()
})

describe('github router', () => {
  it('rejects unauthenticated calls before reaching any service', async () => {
    const caller = githubRouter.createCaller(anonymous)
    await expect(caller.listAccounts()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(caller.removeAccount({ accountId: 'acc' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(caller.disconnectAll()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(mocks.github.removeGitHubAccount).not.toHaveBeenCalled()
    expect(mocks.deleteMany).not.toHaveBeenCalled()
  })

  it('always acts for the session user', async () => {
    const caller = githubRouter.createCaller(session('u1'))
    await caller.listAccounts()
    await caller.removeAccount({ accountId: 'acc' })
    await caller.setDefault({ accountId: 'acc' })
    await caller.checkHealth({ accountId: 'acc' })
    await caller.listRepos({ accountId: 'acc' })
    await caller.disconnectAll()

    expect(mocks.github.listUserAccounts).toHaveBeenCalledWith('u1')
    expect(mocks.github.removeGitHubAccount).toHaveBeenCalledWith('u1', 'acc')
    expect(mocks.github.setDefaultGitHubAccount).toHaveBeenCalledWith('u1', 'acc')
    expect(mocks.github.checkAccountHealth).toHaveBeenCalledWith('u1', 'acc')
    expect(mocks.github.listUserRepos).toHaveBeenCalledWith('u1', 'acc')
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } })
    expect(mocks.userUpdate.mock.calls[0][0].where).toEqual({ id: 'u1' })
  })
})

describe('ai router', () => {
  it('rejects unauthenticated calls before reaching any service', async () => {
    const caller = aiRouter.createCaller(anonymous)
    await expect(caller.settings()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(caller.saveSettings({ provider: 'openai', apiKey: 'k' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    })
    await expect(caller.reportPlan({ slug: 'repo', analysisId: 'a1' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    })
    expect(mocks.ai.saveAiSettings).not.toHaveBeenCalled()
    expect(mocks.ai.reportPlan).not.toHaveBeenCalled()
  })

  it('always acts for the session user', async () => {
    const caller = aiRouter.createCaller(session('u2'))
    await caller.settings()
    await caller.saveSettings({ provider: 'anthropic' })
    await caller.testConnection()
    await caller.findingSuggestion({ slug: 'repo', analysisId: 'a1', findingId: 'f1' })
    await caller.reportPlan({ slug: 'repo', analysisId: 'a1' })

    expect(mocks.ai.getAiSettings).toHaveBeenCalledWith('u2')
    expect(mocks.ai.saveAiSettings).toHaveBeenCalledWith('u2', { provider: 'anthropic' })
    expect(mocks.ai.testAiConnection).toHaveBeenCalledWith('u2')
    expect(mocks.ai.findingSuggestion).toHaveBeenCalledWith('u2', 'repo', { analysisId: 'a1', findingId: 'f1' })
    expect(mocks.ai.reportPlan).toHaveBeenCalledWith('u2', 'repo', { analysisId: 'a1' })
  })
})
