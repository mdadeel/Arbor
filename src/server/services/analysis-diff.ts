import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'
import { filterStoredFindings } from '@/lib/finding-suppression'
import { buildAnalysisDiff, type AnalysisDiff } from '@/lib/analysis-diff'
import type { Finding } from '@/server/analysis/types'
import { requireAccessibleProject } from './project-access'

const DIFF_REPORT_SELECT = {
  id: true,
  createdAt: true,
  overallScore: true,
  architectureScore: true,
  techDebtScore: true,
  performanceScore: true,
  documentationScore: true,
  securityScore: true,
  designSystemScore: true,
  findings: true,
} as const

/** Diff a completed report against the previous completed default-branch scan of the same project. */
export async function compareCompletedAnalyses(
  userId: string,
  slug: string,
  analysisId: string
): Promise<AnalysisDiff | null> {
  const project = await requireAccessibleProject(userId, slug)
  const current = await prisma.analysis.findFirst({
    where: { id: analysisId, projectId: project.id, status: 'completed' },
    select: DIFF_REPORT_SELECT,
  })
  if (!current) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Analysis report not found or did not complete.' })
  }

  const previous = await prisma.analysis.findFirst({
    where: {
      projectId: project.id,
      status: 'completed',
      pullRequestNumber: null,
      id: { not: current.id },
      createdAt: { lt: current.createdAt },
    },
    orderBy: { createdAt: 'desc' },
    select: DIFF_REPORT_SELECT,
  })
  if (!previous) return null

  const suppressions = await prisma.findingSuppression.findMany({
    where: { projectId: project.id },
    select: { ruleId: true, file: true },
  })

  return buildAnalysisDiff(
    { ...previous, findings: filterStoredFindings<Finding>(previous.findings, suppressions) },
    { ...current, findings: filterStoredFindings<Finding>(current.findings, suppressions) }
  )
}
