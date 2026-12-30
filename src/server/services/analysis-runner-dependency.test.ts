import { beforeEach, describe, expect, it, vi } from 'vitest'
import os from 'node:os'
import path from 'node:path'

const hoisted = vi.hoisted(() => ({
  runAnalysis: vi.fn(),
  scanDependencyVulnerabilities: vi.fn(),
  collectGitChurn: vi.fn(),
  cloneRepo: vi.fn(),
  resolveGitHubToken: vi.fn(),
  repoDirFor: vi.fn(),
}))

vi.mock('@/lib/env', () => ({ env: { ANALYSIS_TIMEOUT_MS: 300_000 } }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    analysis: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    project: { update: vi.fn() },
    $transaction: vi.fn(),
  },
}))
vi.mock('@/server/analysis', () => ({
  ANALYSIS_VERSION: 1,
  runAnalysis: hoisted.runAnalysis,
}))
vi.mock('@/server/analysis/walk', () => ({
  AnalysisLimitError: class AnalysisLimitError extends Error {},
}))
vi.mock('@/server/analysis/options', () => ({
  analysisOptionsFromEnv: () => ({}),
}))
vi.mock('./clone', () => ({
  cloneRepo: hoisted.cloneRepo,
  repoDirFor: hoisted.repoDirFor,
}))
vi.mock('./github', () => ({
  resolveGitHubToken: hoisted.resolveGitHubToken,
}))
vi.mock('./dependency-scan', () => ({
  OSV_TIMEOUT_MS: 10_000,
  scanDependencyVulnerabilities: hoisted.scanDependencyVulnerabilities,
}))
vi.mock('./git-churn', () => ({
  GIT_CHURN_TIMEOUT_MS: 5_000,
  collectGitChurn: hoisted.collectGitChurn,
}))

import { prisma } from '@/lib/prisma'
import { processRepositoryAnalysis } from './analysis-runner'

const report = {
  techStack: {},
  structure: { fileCount: 0 },
  metrics: {
    files: 0,
    fileComplexities: [
      { file: 'src/hotspot.ts', loc: 200, cyclomaticComplexity: 20, functionCount: 4 },
    ],
  },
  importGraph: { nodes: [], edges: [] },
  designSystem: {},
  scores: {
    overall: 80,
    architecture: 80,
    techDebt: 80,
    performance: 80,
    documentation: 80,
    security: 80,
    designSystem: 80,
  },
  findings: [
    {
      id: 'secret-x',
      ruleId: 'secret-github-token',
      category: 'security',
      severity: 'critical',
      title: 'Secret',
      detail: 'x',
    },
    {
      id: 'dead-exports',
      category: 'techDebt',
      severity: 'info',
      title: 'Dead exports',
      detail: 'x',
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  hoisted.repoDirFor.mockReturnValue(path.join(os.tmpdir(), 'arbor-runner-dependency-test'))
  hoisted.resolveGitHubToken.mockResolvedValue({ token: 'gh-token' })
  hoisted.cloneRepo.mockResolvedValue({ sha: 'abc123' })
  hoisted.runAnalysis.mockReturnValue(report)
  hoisted.collectGitChurn.mockResolvedValue([
    { file: 'src/hotspot.ts', commits: 6, linesChanged: 120 },
  ])
  hoisted.scanDependencyVulnerabilities.mockResolvedValue([
    {
      id: 'dependency-advisory-lodash-4.17.20',
      ruleId: 'dependency-advisory',
      category: 'security',
      severity: 'warning',
      title: 'lodash@4.17.20 has 1 known vulnerability',
      detail: 'x',
    },
    {
      id: 'dependency-scan-unavailable',
      ruleId: 'dependency-scan-unavailable',
      category: 'analysis',
      severity: 'warning',
      title: 'Dependency vulnerability check unavailable',
      detail: 'x',
    },
  ])
  vi.mocked(prisma.analysis.findUnique).mockResolvedValue({
    id: 'a1',
    projectId: 'p1',
    branch: 'main',
    status: 'queued',
    project: {
      id: 'p1',
      userId: 'u1',
      repoUrl: 'https://github.com/o/r',
      repoFullName: 'o/r',
      suppressions: [{ ruleId: 'dependency-advisory', file: '' }],
    },
  } as never)
  vi.mocked(prisma.analysis.updateMany).mockResolvedValue({ count: 1 } as never)
  vi.mocked(prisma.analysis.update).mockResolvedValue({} as never)
  vi.mocked(prisma.project.update).mockResolvedValue({} as never)
  vi.mocked(prisma.$transaction).mockResolvedValue([] as never)
})

describe('processRepositoryAnalysis dependency advisory merge', () => {
  it('appends OSV findings, applies suppressions, and persists updated counts', async () => {
    const outcome = await processRepositoryAnalysis('a1', {
      deadlineMs: Date.now() + 120_000,
    })

    expect(outcome).toMatchObject({ status: 'completed', analysisId: 'a1' })
    expect(hoisted.scanDependencyVulnerabilities).toHaveBeenCalledWith(
      path.join(os.tmpdir(), 'arbor-runner-dependency-test'),
      { timeoutMs: expect.any(Number) }
    )

    const update = vi.mocked(prisma.analysis.update).mock.calls[0][0]
    const data = update.data as {
      status: string
      findings: Array<{ id: string; ruleId?: string; explanation?: string }>
      findingsCount: number
      criticalFindingsCount: number
      metrics: { hotspots?: Array<{ file: string; score: number }> }
    }
    expect(data.status).toBe('completed')
    // Suppressing a finding hides it but never raises a score.
    expect(data).toMatchObject({ securityScore: 77, overallScore: 79, architectureScore: 80 })
    expect(data.findings.map((finding) => finding.id)).toEqual([
      'secret-x',
      'dead-exports',
      'dependency-scan-unavailable',
      'hotspot-churn-complexity',
    ])
    const hotspot = data.findings[3]
    expect(hotspot.ruleId).toBe('hotspot-churn-complexity')
    expect(hotspot.explanation).toContain('cyclomatic complexity')
    expect(data.findingsCount).toBe(4)
    expect(data.criticalFindingsCount).toBe(1)
    expect(data.metrics.hotspots).toEqual([
      {
        file: 'src/hotspot.ts',
        churn: 6,
        linesChanged: 120,
        cyclomaticComplexity: 20,
        loc: 200,
        score: 120,
        tier: 'high',
      },
    ])
    expect(hoisted.collectGitChurn).toHaveBeenCalledWith(
      path.join(os.tmpdir(), 'arbor-runner-dependency-test'),
      { timeoutMs: expect.any(Number) }
    )
  })
})

describe('processRepositoryAnalysis repository visibility', () => {
  it('refreshes the stored visibility from GitHub on a branch scan', async () => {
    hoisted.cloneRepo.mockResolvedValue({ sha: 'abc123', repoPrivate: true })

    await processRepositoryAnalysis('a1', { deadlineMs: Date.now() + 120_000 })

    const projectUpdate = vi.mocked(prisma.project.update).mock.calls[0][0]
    expect(projectUpdate.data).toMatchObject({ repoPrivate: true })
  })

  it('leaves the stored visibility alone when GitHub did not report it', async () => {
    hoisted.cloneRepo.mockResolvedValue({ sha: 'abc123', repoPrivate: null })

    await processRepositoryAnalysis('a1', { deadlineMs: Date.now() + 120_000 })

    const projectUpdate = vi.mocked(prisma.project.update).mock.calls[0][0]
    expect(projectUpdate.data).not.toHaveProperty('repoPrivate')
  })
})
