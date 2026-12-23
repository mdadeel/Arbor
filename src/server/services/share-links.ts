import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import { filterStoredFindings } from '@/lib/finding-suppression'
import { buildShareUrl, generateShareToken, hashShareToken, isValidShareToken } from '@/lib/share-link'
import type { Finding } from '@/server/analysis/types'
import { requireAccessibleProject } from './project-access'

export interface CreateShareLinkResult {
  url: string
  sharedAt: string
}

export async function createShareLink(
  userId: string,
  slug: string,
  analysisId: string
): Promise<CreateShareLinkResult> {
  const project = await requireAccessibleProject(userId, slug)
  const analysis = await prisma.analysis.findFirst({
    where: { id: analysisId, projectId: project.id, status: 'completed' },
    select: { id: true },
  })
  if (!analysis) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Completed analysis not found.',
    })
  }

  const token = generateShareToken()
  const sharedAt = new Date()
  await prisma.analysis.update({
    where: { id: analysis.id },
    data: { shareTokenHash: hashShareToken(token), sharedAt },
  })

  return { url: buildShareUrl(env.APP_URL, token), sharedAt: sharedAt.toISOString() }
}

export async function revokeShareLink(
  userId: string,
  slug: string,
  analysisId: string
): Promise<{ revoked: boolean }> {
  const project = await requireAccessibleProject(userId, slug)
  const result = await prisma.analysis.updateMany({
    where: { id: analysisId, projectId: project.id, shareTokenHash: { not: null } },
    data: { shareTokenHash: null, sharedAt: null },
  })
  return { revoked: result.count > 0 }
}

export interface SharedReport {
  project: {
    name: string
    repoFullName: string
    defaultBranch: string
    repoPrivate: boolean
  }
  branch: string
  commitSha: string | null
  overallScore: number | null
  architectureScore: number | null
  techDebtScore: number | null
  performanceScore: number | null
  documentationScore: number | null
  securityScore: number | null
  designSystemScore: number | null
  techStack: unknown
  structure: unknown
  metrics: unknown
  findings: Finding[]
  durationMs: number | null
  createdAt: Date
  completedAt: Date | null
  sharedAt: Date | null
}

export async function getSharedAnalysis(token: string): Promise<SharedReport | null> {
  if (!isValidShareToken(token)) return null

  const analysis = await prisma.analysis.findFirst({
    where: { shareTokenHash: hashShareToken(token), status: 'completed' },
    select: {
      branch: true,
      commitSha: true,
      overallScore: true,
      architectureScore: true,
      techDebtScore: true,
      performanceScore: true,
      documentationScore: true,
      securityScore: true,
      designSystemScore: true,
      techStack: true,
      structure: true,
      metrics: true,
      findings: true,
      durationMs: true,
      createdAt: true,
      completedAt: true,
      sharedAt: true,
      project: {
        select: {
          name: true,
          repoFullName: true,
          defaultBranch: true,
          repoPrivate: true,
          suppressions: { select: { ruleId: true, file: true } },
        },
      },
    },
  })
  if (!analysis) return null

  const { suppressions, ...project } = analysis.project
  return {
    project,
    branch: analysis.branch,
    commitSha: analysis.commitSha,
    overallScore: analysis.overallScore,
    architectureScore: analysis.architectureScore,
    techDebtScore: analysis.techDebtScore,
    performanceScore: analysis.performanceScore,
    documentationScore: analysis.documentationScore,
    securityScore: analysis.securityScore,
    designSystemScore: analysis.designSystemScore,
    techStack: analysis.techStack,
    structure: analysis.structure,
    metrics: analysis.metrics,
    findings: filterStoredFindings<Finding>(analysis.findings, suppressions),
    durationMs: analysis.durationMs,
    createdAt: analysis.createdAt,
    completedAt: analysis.completedAt,
    sharedAt: analysis.sharedAt,
  }
}
