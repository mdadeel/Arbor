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
  publishPullRequestStatus: vi.fn(),
}))

vi.mock('@/lib/env', () => ({ env: { ANALYSIS_TIMEOUT_MS: 300_000 } }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    analysis: { findUnique: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    project: { update: vi.fn() },
    $transaction: vi.fn(),
  },
}))
vi.mock('@/server/analysis', () => ({ ANALYSIS_VERSION: 1, runAnalysis: hoisted.runAnalysis }))
vi.mock('@/server/analysis/walk', () => ({
  AnalysisLimitError: class AnalysisLimitError extends Error {},
}))
vi.mock('@/server/analysis/options', () => ({ analysisOptionsFromEnv: () => ({}) }))
vi.mock('./clone', () => ({ cloneRepo: hoisted.cloneRepo, repoDirFor: hoisted.repoDirFor }))
vi.mock('./github', () => ({ resolveGitHubToken: hoisted.resolveGitHubToken }))
vi.mock('./dependency-scan', () => ({
  OSV_TIMEOUT_MS: 10_000,
  scanDependencyVulnerabilities: hoisted.scanDependencyVulnerabilities,
}))
vi.mock('./git-churn', () => ({
  GIT_CHURN_TIMEOUT_MS: 5_000,
  collectGitChurn: hoisted.collectGitChurn,
}))
vi.mock('./pull-request-checks', () => ({
  publishPullRequestStatus: hoisted.publishPullRequestStatus,
}))

import { prisma } from '@/lib/prisma'
import { processRepositoryAnalysis } from './analysis-runner'

const headSha = 'b'.repeat(40)

function reportWith(findings: Array<{ severity: string }>, overall = 88) {
  return {
    techStack: {},
    structure: { fileCount: 0 },
    metrics: { files: 0 },
    importGraph: { nodes: [], edges: [] },
    designSystem: {},
    scores: {
      overall,
      architecture: 88,
      techDebt: 88,
      performance: 88,
      documentation: 88,
      security: 88,
      designSystem: 88,
    },
    findings: findings.map((finding, index) => ({
      id: `f${index}`,
      category: 'security',
      severity: finding.severity,
      title: 'Finding',
      detail: 'x',
    })),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  hoisted.repoDirFor.mockReturnValue(path.join(os.tmpdir(), 'arbor-runner-pr-test'))
  hoisted.resolveGitHubToken.mockResolvedValue({ token: 'gh-token' })
  hoisted.cloneRepo.mockResolvedValue({ sha: 'a'.repeat(40) })
  hoisted.runAnalysis.mockReturnValue(reportWith([{ severity: 'info' }]))
  hoisted.collectGitChurn.mockResolvedValue([])
  hoisted.scanDependencyVulnerabilities.mockResolvedValue([])
  hoisted.publishPullRequestStatus.mockResolvedValue(true)
  vi.mocked(prisma.analysis.findUnique).mockResolvedValue({
    id: 'a1',
    projectId: 'p1',
    branch: 'feature',
    status: 'queued',
    pullRequestNumber: 7,
    requestedCommitSha: headSha,
    project: {
      id: 'p1',
      userId: 'u1',
      slug: 'repo',
      repoUrl: 'https://github.com/o/r',
      repoFullName: 'o/r',
      suppressions: [],
    },
  } as never)
  vi.mocked(prisma.analysis.findFirst).mockResolvedValue(null)
  vi.mocked(prisma.analysis.updateMany).mockResolvedValue({ count: 1 } as never)
  vi.mocked(prisma.analysis.update).mockResolvedValue({} as never)
  vi.mocked(prisma.project.update).mockResolvedValue({} as never)
  vi.mocked(prisma.$transaction).mockResolvedValue([] as never)
})

describe('processRepositoryAnalysis pull request checks', () => {
  it('clones the PR ref and publishes a passing commit status on success', async () => {
    await processRepositoryAnalysis('a1')

    expect(hoisted.cloneRepo).toHaveBeenCalledWith(
      expect.objectContaining({ pullRequestNumber: 7 })
    )
    expect(hoisted.publishPullRequestStatus).toHaveBeenCalledWith({
      userId: 'u1',
      repoFullName: 'o/r',
      sha: headSha,
      state: 'success',
      description: 'Score 88/100 · 0 critical · 0 warnings',
      slug: 'repo',
      analysisId: 'a1',
    })
  })

  it('publishes failure when critical findings exist and ignores status errors', async () => {
    hoisted.runAnalysis.mockReturnValueOnce(reportWith([{ severity: 'critical' }], 64))
    hoisted.publishPullRequestStatus.mockRejectedValueOnce(new Error('github down'))

    await expect(processRepositoryAnalysis('a1')).resolves.toMatchObject({ status: 'completed' })

    expect(hoisted.publishPullRequestStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        state: 'failure',
        description: 'Score 64/100 · 1 critical · 0 warnings',
      })
    )
  })

  it('passes when the critical finding already exists on the default branch', async () => {
    hoisted.runAnalysis.mockReturnValueOnce(reportWith([{ severity: 'critical' }], 64))
    vi.mocked(prisma.analysis.findFirst).mockResolvedValueOnce({
      findings: reportWith([{ severity: 'critical' }]).findings,
    } as never)

    await processRepositoryAnalysis('a1')

    expect(hoisted.publishPullRequestStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        state: 'success',
        description: 'Score 64/100 · 0 new critical (1 total) · 0 warnings',
      })
    )
  })

  it('never writes a pull request score onto the project', async () => {
    await processRepositoryAnalysis('a1')

    expect(prisma.project.update).not.toHaveBeenCalled()
  })

  it('publishes an error status when the analysis fails', async () => {
    hoisted.cloneRepo.mockRejectedValueOnce(new Error('clone exploded'))

    await expect(processRepositoryAnalysis('a1')).rejects.toThrow('clone exploded')

    expect(hoisted.publishPullRequestStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        sha: headSha,
        state: 'error',
        description: expect.stringMatching(/Arbor analysis failed/),
      })
    )
  })

  it('does not post commit statuses for regular branch analyses', async () => {
    vi.mocked(prisma.analysis.findUnique).mockResolvedValueOnce({
      id: 'a1',
      projectId: 'p1',
      branch: 'main',
      status: 'queued',
      pullRequestNumber: null,
      requestedCommitSha: null,
      project: {
        id: 'p1',
        userId: 'u1',
        slug: 'repo',
        repoUrl: 'https://github.com/o/r',
        repoFullName: 'o/r',
        suppressions: [],
      },
    } as never)

    await processRepositoryAnalysis('a1')

    expect(hoisted.publishPullRequestStatus).not.toHaveBeenCalled()
  })
})
