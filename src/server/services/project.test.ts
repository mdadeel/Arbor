import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    analysis: { findFirst: vi.fn(), findMany: vi.fn() },
    findingSuppression: { findMany: vi.fn() },
  },
}))

import { prisma } from '@/lib/prisma'
import { createProject, listProjects, getProjectBySlug } from './project'

describe('project service', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  const projectInput = {
    name: 'My Repo',
    repoFullName: 'owner/repo',
    repoUrl: 'https://github.com/owner/repo',
    defaultBranch: 'main',
    repoPrivate: false,
  }

  it('creates a project owned by the user with a unique slug', async () => {
    vi.mocked(prisma.project.findMany).mockResolvedValueOnce([{ slug: 'my-repo' }] as any)
    vi.mocked(prisma.project.create).mockResolvedValueOnce({ id: 'project-1', slug: 'my-repo-2' } as any)

    const project = await createProject('user-1', projectInput)

    expect(project.id).toBe('project-1')
    expect(prisma.project.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        slug: 'my-repo-2',
        repoFullName: 'owner/repo',
      }),
    })
  })

  it('lists only active projects owned by the user', async () => {
    vi.mocked(prisma.project.findMany).mockResolvedValueOnce([] as any)

    await listProjects('user-1')

    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', status: 'active' },
        include: expect.objectContaining({
          _count: { select: { analyses: { where: { pullRequestNumber: null } } } },
          analyses: expect.objectContaining({ take: 6 }),
        }),
      })
    )
  })

  it('returns null when the user has no project with that slug', async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null as any)

    await expect(getProjectBySlug('user-1', 'missing')).resolves.toBeNull()
    expect(prisma.analysis.findMany).not.toHaveBeenCalled()
  })

  it('loads project details, recent analyses and latest completed report', async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
      id: 'project-1',
      slug: 'demo',
      _count: { analyses: 3 },
    } as any)
    vi.mocked(prisma.analysis.findMany).mockResolvedValueOnce([
      { id: 'analysis-2', status: 'completed' },
    ] as any)
    vi.mocked(prisma.analysis.findFirst).mockResolvedValueOnce({
      id: 'analysis-2',
      status: 'completed',
      findings: [
        { id: 'secret-a', ruleId: 'secret-a', category: 'security', severity: 'critical', title: 'a', detail: 'a', file: 'src/a.ts' },
        { id: 'other', ruleId: 'other', category: 'techDebt', severity: 'info', title: 'b', detail: 'b' },
      ],
    } as any)
    vi.mocked(prisma.findingSuppression.findMany).mockResolvedValueOnce([
      { id: 's1', ruleId: 'secret-a', file: '', reason: null, createdAt: new Date() },
    ] as any)

    const project = await getProjectBySlug('user-1', 'demo')

    expect(project).toMatchObject({
      id: 'project-1',
      analysesCount: 3,
      latestCompletedAnalysis: { id: 'analysis-2', findings: [{ id: 'other' }] },
      analyses: [{ id: 'analysis-2' }],
      suppressions: [{ id: 's1', ruleId: 'secret-a' }],
    })
    expect(prisma.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1', slug: 'demo' } })
    )
    expect(prisma.analysis.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId: 'project-1', status: 'completed', pullRequestNumber: null },
      })
    )
  })
})
