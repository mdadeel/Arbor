import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findFirst: vi.fn() },
    findingSuppression: { findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    analysis: { findFirst: vi.fn(), update: vi.fn() },
  },
}))

import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'
import { listSuppressions, suppressFinding, unsuppressFinding } from './suppressions'

const project = {
  id: 'p1',
  slug: 'proj',
  userId: 'u1',
  repoUrl: 'https://github.com/o/r',
  repoFullName: 'o/r',
  defaultBranch: 'main',
  name: 'Proj',
  repoPrivate: false,
}

const storedFindings = [
  { id: 'f1', ruleId: 'secret-x', category: 'security', severity: 'critical', title: 't', detail: 'd', file: 'src/a.ts' },
  { id: 'f2', ruleId: 'other', category: 'techDebt', severity: 'info', title: 't', detail: 'd' },
]

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(prisma.project.findFirst).mockResolvedValue(project as never)
  vi.mocked(prisma.findingSuppression.upsert).mockResolvedValue({
    id: 's1',
    ruleId: 'secret-x',
    file: '',
    reason: null,
    createdAt: new Date('2026-12-20T00:00:00Z'),
  } as never)
  vi.mocked(prisma.analysis.findFirst).mockResolvedValue({ id: 'a1', findings: storedFindings } as never)
  vi.mocked(prisma.analysis.update).mockResolvedValue({} as never)
})

describe('suppression service', () => {
  it('lists suppressions for an accessible project', async () => {
    vi.mocked(prisma.findingSuppression.findMany).mockResolvedValueOnce([{ id: 's1' }] as never)

    await expect(listSuppressions('u1', 'proj')).resolves.toEqual([{ id: 's1' }])
    expect(prisma.findingSuppression.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: 'p1' }, orderBy: { createdAt: 'desc' } })
    )
  })

  it('suppresses a rule project-wide when no file is given and refreshes latest counts', async () => {
    vi.mocked(prisma.findingSuppression.findMany).mockResolvedValueOnce([
      { ruleId: 'secret-x', file: '' },
    ] as never)

    await suppressFinding('u1', 'proj', { ruleId: 'secret-x' })

    expect(prisma.findingSuppression.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId_ruleId_file: { projectId: 'p1', ruleId: 'secret-x', file: '' } },
        create: expect.objectContaining({ projectId: 'p1', ruleId: 'secret-x', file: '' }),
      })
    )
    expect(prisma.analysis.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { findingsCount: 1, criticalFindingsCount: 0 },
    })
  })

  it('keeps file-scoped suppressions scoped to that file when refreshing counts', async () => {
    vi.mocked(prisma.findingSuppression.findMany).mockResolvedValueOnce([
      { ruleId: 'secret-x', file: 'src/other.ts' },
    ] as never)

    await suppressFinding('u1', 'proj', { ruleId: 'secret-x', file: 'src/a.ts', reason: 'fixture' })

    expect(prisma.findingSuppression.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId_ruleId_file: { projectId: 'p1', ruleId: 'secret-x', file: 'src/a.ts' } },
        create: expect.objectContaining({ file: 'src/a.ts', reason: 'fixture' }),
      })
    )
    expect(prisma.analysis.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { findingsCount: 2, criticalFindingsCount: 1 },
    })
  })

  it('removes a suppression only within the owned project and refreshes counts', async () => {
    vi.mocked(prisma.findingSuppression.deleteMany).mockResolvedValueOnce({ count: 1 } as never)
    vi.mocked(prisma.findingSuppression.findMany).mockResolvedValueOnce([] as never)

    await expect(unsuppressFinding('u1', 'proj', 's1')).resolves.toEqual({ removed: 1 })
    expect(prisma.findingSuppression.deleteMany).toHaveBeenCalledWith({
      where: { id: 's1', projectId: 'p1' },
    })
    expect(prisma.analysis.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { findingsCount: 2, criticalFindingsCount: 1 },
    })
  })

  it('does not refresh counts when nothing was removed', async () => {
    vi.mocked(prisma.findingSuppression.deleteMany).mockResolvedValueOnce({ count: 0 } as never)

    await expect(unsuppressFinding('u1', 'proj', 'missing')).resolves.toEqual({ removed: 0 })
    expect(prisma.analysis.findFirst).not.toHaveBeenCalled()
  })

  it('rejects projects that are not owned by the user', async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null)

    await expect(suppressFinding('u1', 'proj', { ruleId: 'secret-x' })).rejects.toBeInstanceOf(TRPCError)
    expect(prisma.findingSuppression.upsert).not.toHaveBeenCalled()
  })
})
