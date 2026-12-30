// Repository-analysis pipeline used by the serverless cron processor.
// Owns claiming, cloning, analyzing, persistence and failure classification.
import fs from 'node:fs'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import { ANALYSIS_VERSION, runAnalysis } from '@/server/analysis'
import { filterStoredFindings, filterSuppressedFindings } from '@/lib/finding-suppression'
import { AnalysisLimitError } from '@/server/analysis/walk'
import { applyAdvisories } from '@/server/analysis/score'
import { analysisOptionsFromEnv } from '@/server/analysis/options'
import { cloneRepo, repoDirFor } from '@/server/services/clone'
import { resolveGitHubToken } from '@/server/services/github'
import { OSV_TIMEOUT_MS, scanDependencyVulnerabilities } from '@/server/services/dependency-scan'
import { GIT_CHURN_TIMEOUT_MS, collectGitChurn } from '@/server/services/git-churn'
import type { Finding } from '@/server/analysis/types'
import { enrichFinding } from '@/server/analysis/finding-guidance'
import { buildHotspots, hotspotFinding } from '@/lib/hotspots'
import type { ScanStep } from '@/lib/scan-progress'
import { evaluatePullRequestCheck } from '@/lib/workflow'
import { publishPullRequestStatus } from '@/server/services/pull-request-checks'

export type AnalysisErrorCode =
  | 'ANALYSIS_TIMEOUT'
  | 'ANALYSIS_LIMIT'
  | 'REPOSITORY_TOO_LARGE'
  | 'REPO_NOT_FOUND'
  | 'GITHUB_AUTH'
  | 'GITHUB_RATE_LIMIT'
  | 'ANALYSIS_INTERNAL'

export type AnalysisRunOutcome =
  | { status: 'completed'; analysisId: string; durationMs: number }
  /** Another processor claimed the row between selection and claim. */
  | { status: 'contended' }

const ANALYZE_SELECT = {
  id: true,
  projectId: true,
  branch: true,
  status: true,
  pullRequestNumber: true,
  requestedCommitSha: true,
  project: {
    select: {
      id: true,
      userId: true,
      slug: true,
      repoUrl: true,
      repoFullName: true,
      repoPrivate: true,
      suppressions: { select: { ruleId: true, file: true } },
    },
  },
} satisfies Prisma.AnalysisSelect

/** Next queued repository analysis, oldest first (cron route work picker). */
export async function pickNextQueuedAnalysis() {
  return prisma.analysis.findFirst({
    where: { status: 'queued' },
    orderBy: { createdAt: 'asc' },
    select: ANALYZE_SELECT,
  })
}

/**
 * Map a thrown error to a stable machine code for storage and UI guidance.
 * Structured codes (`CODE: message`) are matched exactly by
 * `getFailureExplanation`; the string patterns are a fallback for legacy rows.
 */
export function classifyAnalysisError(error: unknown): { code: AnalysisErrorCode; message: string } {
  const message = error instanceof Error ? error.message : 'Unknown analysis error'
  if (error instanceof AnalysisLimitError || (error instanceof Error && error.name === 'AnalysisLimitError')) {
    const code = (error as AnalysisLimitError).code
    if (code === 'REPOSITORY_TOO_LARGE') return { code, message }
    if (code === 'ANALYSIS_LIMIT') return { code, message }
    return { code: 'ANALYSIS_TIMEOUT', message }
  }
  // Git asks for a login both when a repository is private and when it does not exist.
  if (/could not read username/i.test(message)) {
    return { code: 'REPO_NOT_FOUND', message: 'GitHub has no such repository, or Arbor has no access to it.' }
  }
  if (/repository .*not found|repository not found on github|\bHTTP 404\b/i.test(message)) {
    return { code: 'REPO_NOT_FOUND', message }
  }
  if (/bad credentials|invalid username or token|authentication failed|\bHTTP 401\b|token is invalid or expired|reconnect github/i.test(message)) {
    return { code: 'GITHUB_AUTH', message }
  }
  if (/rate limit exceeded|\bHTTP 403\b/i.test(message)) {
    return { code: 'GITHUB_RATE_LIMIT', message }
  }
  if (/timed out|\btimeout\b/i.test(message)) {
    return { code: 'ANALYSIS_TIMEOUT', message }
  }
  return { code: 'ANALYSIS_INTERNAL', message }
}

export function formatAnalysisError(code: AnalysisErrorCode, message: string): string {
  return message.startsWith(`${code}:`) ? message : `${code}: ${message}`
}

/** Record the running step, which the progress bar reads until the report replaces it. */
async function recordStep(analysisId: string, step: ScanStep, data: Prisma.AnalysisUpdateManyMutationInput = {}) {
  await prisma.analysis.updateMany({
    where: { id: analysisId, status: { in: ['cloning', 'analyzing'] } },
    data: { ...data, metrics: { progress: { step } } },
  })
}

/** Findings of the newest default-branch report, so a PR is judged on what it adds. */
async function baselineFindings(projectId: string, suppressions: readonly { ruleId: string; file: string }[]) {
  const baseline = await prisma.analysis.findFirst({
    where: { projectId, status: 'completed', pullRequestNumber: null },
    orderBy: { createdAt: 'desc' },
    select: { findings: true },
  })
  return baseline ? filterStoredFindings<Finding>(baseline.findings, suppressions) : null
}

/**
 * Claim and process one repository analysis. `deadlineMs` is an optional wall
 * clock cap (serverless invocation budget); the per-analysis timeout
 * (`ANALYSIS_TIMEOUT_MS`) always applies on top of it.
 */
export async function processRepositoryAnalysis(
  analysisId: string,
  options: { deadlineMs?: number } = {}
): Promise<AnalysisRunOutcome> {
  const { deadlineMs } = options
  const analysis = await prisma.analysis.findUnique({
    where: { id: analysisId },
    select: ANALYZE_SELECT,
  })
  if (!analysis) {
    throw new Error(`Analysis ${analysisId} was not found.`)
  }

  // Overlapping cron invocations share the database. An atomic state
  // transition prevents two processors from cloning/analyzing the same job.
  const claim = await prisma.analysis.updateMany({
    where: { id: analysisId, status: 'queued' },
    data: { status: 'cloning', startedAt: new Date(), errorMessage: null, completedAt: null },
  })
  if (claim.count === 0) return { status: 'contended' }

  const project = analysis.project
  const started = Date.now()
  const repoDir = repoDirFor(analysisId)

  try {
    await recordStep(analysisId, 'access')
    let token: string | null = null
    try {
      token = (await resolveGitHubToken(project.userId)).token
    } catch (error) {
      // Either renewal failed or, when decryption fails, this processor's ENCRYPTION_SECRET
      // differs from the app that stored the token. Public repositories need no token.
      if (project.repoPrivate) throw error
      console.warn(
        `[analysis-runner] No usable GitHub token for project ${project.id} (check ENCRYPTION_SECRET on this processor):`,
        error instanceof Error ? error.message : 'unknown error'
      )
    }
    await recordStep(analysisId, 'clone')

    const { sha, repoPrivate } = await cloneRepo({
      repoUrl: project.repoUrl,
      repoFullName: project.repoFullName,
      branch: analysis.branch,
      destination: repoDir,
      token: token ?? undefined,
      pullRequestNumber: analysis.pullRequestNumber ?? undefined,
    })

    await recordStep(analysisId, 'code', { status: 'analyzing', commitSha: sha })

    const budgetMs = Math.min(
      env.ANALYSIS_TIMEOUT_MS - (Date.now() - started),
      deadlineMs ? deadlineMs - Date.now() : Number.POSITIVE_INFINITY
    )
    if (budgetMs <= 0) {
      throw new AnalysisLimitError('Analysis timed out while the repository was being cloned.', 'ANALYSIS_TIMEOUT')
    }
    const report = runAnalysis(repoDir, analysisOptionsFromEnv(budgetMs))
    await recordStep(analysisId, 'dependencies')
    // Advisory lookup runs outside the pure engine and is bounded by the remaining
    // worker budget so a slow/unreachable OSV.dev never fails or stalls a scan.
    const dependencyBudgetMs =
      deadlineMs === undefined
        ? OSV_TIMEOUT_MS
        : Math.max(0, Math.min(OSV_TIMEOUT_MS, deadlineMs - Date.now() - 1_000))
    const dependencyFindings = await scanDependencyVulnerabilities(repoDir, { timeoutMs: dependencyBudgetMs })
    await recordStep(analysisId, 'history')
    // Git history churn is read locally from the temporary clone (bounded and
    // best-effort: git failures simply produce no hotspots).
    const churnBudgetMs =
      deadlineMs === undefined
        ? GIT_CHURN_TIMEOUT_MS
        : Math.max(0, Math.min(GIT_CHURN_TIMEOUT_MS, deadlineMs - Date.now() - 1_000))
    const churn = await collectGitChurn(repoDir, { timeoutMs: churnBudgetMs })
    const hotspots = buildHotspots({
      churn,
      complexities: report.metrics.fileComplexities ?? [],
    })
    const hotspotFindingValue = hotspotFinding(hotspots)
    const hotspotFindings = hotspotFindingValue ? [enrichFinding(hotspotFindingValue)] : []
    const findings = filterSuppressedFindings(
      [...report.findings, ...dependencyFindings, ...hotspotFindings],
      project.suppressions
    )
    const scores = applyAdvisories(report.scores, dependencyFindings)
    const persistedMetrics = {
      ...report.metrics,
      fileComplexities: (report.metrics.fileComplexities ?? []).slice(0, 50),
      ...(hotspots.length > 0 ? { hotspots } : {}),
    }
    await recordStep(analysisId, 'save')

    const durationMs = Date.now() - started
    const json = <T,>(value: T): Prisma.InputJsonValue => value as unknown as Prisma.InputJsonValue
    await prisma.$transaction([
      prisma.analysis.update({
        where: { id: analysisId },
        data: {
          status: 'completed',
          analysisVersion: ANALYSIS_VERSION,
          durationMs,
          completedAt: new Date(),
          overallScore: scores.overall,
          architectureScore: scores.architecture,
          techDebtScore: scores.techDebt,
          performanceScore: scores.performance,
          documentationScore: scores.documentation,
          securityScore: scores.security,
          designSystemScore: scores.designSystem,
          techStack: json(report.techStack),
          structure: json(report.structure),
          findings: json(findings),
          findingsCount: findings.length,
          criticalFindingsCount: findings.filter((finding) => finding.severity === 'critical').length,
          dependencyGraph: json(report.importGraph),
          metrics: json(persistedMetrics),
          designSystem: json(report.designSystem),
        },
      }),
      // A pull request is not the project's health: only branch scans update it.
      ...(analysis.pullRequestNumber == null
        ? [
            prisma.project.update({
              where: { id: project.id },
              data: {
                detectedStack: json(report.techStack),
                latestScores: json(scores),
                lastAnalyzedAt: new Date(),
                // Keep visibility in step with GitHub so a repo made private later stops
                // exposing its score through the public badge.
                ...(typeof repoPrivate === 'boolean' ? { repoPrivate } : {}),
              },
            }),
          ]
        : []),
    ])

    if (analysis.pullRequestNumber != null) {
      // Commit status reporting is advisory and must never fail the analysis.
      try {
        const check = evaluatePullRequestCheck({
          overallScore: scores.overall,
          findings,
          baseline: await baselineFindings(project.id, project.suppressions),
        })
        await publishPullRequestStatus({
          userId: project.userId,
          repoFullName: project.repoFullName,
          sha: analysis.requestedCommitSha ?? sha,
          state: check.state,
          description: check.description,
          slug: project.slug,
          analysisId,
        })
      } catch {
        // best effort
      }
    }

    return { status: 'completed', analysisId, durationMs }
  } catch (error) {
    const { code, message } = classifyAnalysisError(error)
    const stored = formatAnalysisError(code, message)
    await prisma.analysis.updateMany({
      where: { id: analysisId, status: { not: 'completed' } },
      data: { status: 'failed', errorMessage: stored.slice(0, 1000), completedAt: new Date() },
    }).catch(() => {})
    if (analysis.pullRequestNumber != null && analysis.requestedCommitSha) {
      try {
        await publishPullRequestStatus({
          userId: project.userId,
          repoFullName: project.repoFullName,
          sha: analysis.requestedCommitSha,
          state: 'error',
          description: `Arbor analysis failed: ${message}`,
          slug: project.slug,
          analysisId,
        })
      } catch {
        // best effort
      }
    }
    throw error
  } finally {
    try {
      fs.rmSync(repoDir, { recursive: true, force: true })
    } catch (error) {
      console.warn(`[analysis-runner] clone cleanup failed for ${analysisId}:`, error instanceof Error ? error.message : 'unknown error')
    }
  }
}
