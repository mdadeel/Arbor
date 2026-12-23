import { expect, it, vi } from 'vitest'

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { project: { findMany } } }))

import { getSecurityOverview } from './security-overview'

const finding = (id: string, category: string, severity: string) => ({ id, category, severity, title: id, detail: '', file: `${id}.ts`, line: 1 })

it('counts unsuppressed security findings and keeps unscanned projects out of the scanned total', async () => {
  findMany.mockResolvedValue([
    {
      slug: 'a', name: 'A', suppressions: [{ ruleId: 'hidden', file: '' }],
      analyses: [{ findings: [finding('warn', 'security', 'warning'), finding('hidden', 'security', 'critical'), finding('debt', 'techDebt', 'critical')] }],
    },
    { slug: 'b', name: 'B', suppressions: [], analyses: [{ findings: [finding('crit', 'security', 'critical')] }] },
    { slug: 'c', name: 'C', suppressions: [], analyses: [] },
  ])

  const overview = await getSecurityOverview('u1')

  expect(overview).toMatchObject({ total: 2, critical: 1, affectedProjects: 2, scannedProjects: 2, criticalByProject: { b: 1 } })
  expect(overview.issues.map((issue) => issue.title)).toEqual(['crit', 'warn'])
  expect(findMany.mock.calls[0][0].where).toEqual({ userId: 'u1', status: 'active' })
})
