import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findFirst: vi.fn() },
    analysis: { findFirst: vi.fn() },
    findingSuppression: { findMany: vi.fn() },
  },
}))

import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'
import { compareCompletedAnalyses } from './analysis-diff'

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

const current = {
  id: 'a2',
  createdAt: new Date('2026-12-20T02:00:00Z'),
  overallScore: 80,
  architectureScore: 80,
  techDebtScore: 70,
  performanceScore: 70,
  documentationScore: 70,
  securityScore: 90,
  designSystemScore: 70,
  findings: [
    { id: 'f1', ruleId: 'secret-x', category: 'security', severity: 'warning', title: 'x', detail: 'd', file: 'src/a.ts' },
  ],
}

const previous = {
  id: 'a1',
  createdAt: new Date('2026-12-20T01:00:00Z'),
  overallScore: 70,
  architectureScore: 80,
  techDebtScore: 70,
  performanceScore: 70,
  documentationScore: 70,
  securityScore: 90,
  designSystemScore: 70,
  findings: [
    { id: 'f0', ruleId: 'dead-exports', category: 'techDebt', severity: 'info', title: 'unused', detail: 'd' },
  ],
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(prisma.project.findFirst).mockResolvedValue(project as never)
  vi.mocked(prisma.analysis.findFirst)
    .mockResolvedValueOnce(current as never)
    .mockResolvedValueOnce(previous as never)
  vi.mocked(prisma.findingSuppression.findMany).mockResolvedValue([] as never)
})

describe('compareCompletedAnalyses', () => {
  it('compares the report against the previous completed scan', async () => {
    const diff = await compareCompletedAnalyses('u1', 'proj', 'a2')

    expect(diff?.scores.find((s) => s.key === 'overall')?.delta).toBe(10)
    expect(diff?.newFindings.map((f) => f.id)).toEqual(['f1'])
    expect(diff?.resolvedFindings.map((f) => f.id)).toEqual(['f0'])
    expect(prisma.analysis.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { projectId: 'p1', status: 'completed', pullRequestNumber: null, id: { not: 'a2' }, createdAt: { lt: current.createdAt } },
      })
    )
  })

  it('returns null when there is no previous completed scan', async () => {
    vi.mocked(prisma.analysis.findFirst).mockReset()
    vi.mocked(prisma.analysis.findFirst)
      .mockResolvedValueOnce(current as never)
      .mockResolvedValueOnce(null)

    await expect(compareCompletedAnalyses('u1', 'proj', 'a2')).resolves.toBeNull()
  })

  it('filters both reports with current suppressions', async () => {
    vi.mocked(prisma.findingSuppression.findMany).mockResolvedValue([
      { ruleId: 'secret-x', file: '' },
    ] as never)

    const diff = await compareCompletedAnalyses('u1', 'proj', 'a2')

    expect(diff?.newFindings).toEqual([])
    expect(diff?.resolvedFindings.map((f) => f.id)).toEqual(['f0'])
  })

  it('throws NOT_FOUND when the current report is unavailable', async () => {
    vi.mocked(prisma.analysis.findFirst).mockReset()
    vi.mocked(prisma.analysis.findFirst).mockResolvedValue(null)

    await expect(compareCompletedAnalyses('u1', 'proj', 'a2')).rejects.toBeInstanceOf(TRPCError)
  })
})
