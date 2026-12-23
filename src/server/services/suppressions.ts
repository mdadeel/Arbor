import { prisma } from '@/lib/prisma'
import { filterStoredFindings } from '@/lib/finding-suppression'
import type { Finding } from '@/server/analysis/types'
import { requireAccessibleProject } from './project-access'

const SUPPRESSION_SELECT = {
  id: true,
  ruleId: true,
  file: true,
  reason: true,
  createdAt: true,
} as const

export async function listSuppressions(userId: string, slug: string) {
  const project = await requireAccessibleProject(userId, slug)
  return prisma.findingSuppression.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: 'desc' },
    select: SUPPRESSION_SELECT,
  })
}

export interface SuppressFindingInput {
  ruleId: string
  file?: string
  reason?: string
}

/**
 * Keep the denormalized finding totals on the latest completed scan in sync
 * after a suppression changes, without rewriting the stored findings JSON.
 */
async function refreshLatestSuppressedCounts(projectId: string): Promise<void> {
  const [latest, suppressions] = await Promise.all([
    prisma.analysis.findFirst({
      where: { projectId, status: 'completed', pullRequestNumber: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, findings: true },
    }),
    prisma.findingSuppression.findMany({
      where: { projectId },
      select: { ruleId: true, file: true },
    }),
  ])
  if (!latest) return

  const visible = filterStoredFindings<Finding>(latest.findings, suppressions)
  await prisma.analysis.update({
    where: { id: latest.id },
    data: {
      findingsCount: visible.length,
      criticalFindingsCount: visible.filter((finding) => finding.severity === 'critical').length,
    },
  })
}

export async function suppressFinding(userId: string, slug: string, input: SuppressFindingInput) {
  const project = await requireAccessibleProject(userId, slug)
  const file = input.file ?? ''
  const suppression = await prisma.findingSuppression.upsert({
    where: { projectId_ruleId_file: { projectId: project.id, ruleId: input.ruleId, file } },
    create: {
      projectId: project.id,
      ruleId: input.ruleId,
      file,
      reason: input.reason ?? null,
    },
    update: { reason: input.reason ?? null },
    select: SUPPRESSION_SELECT,
  })
  await refreshLatestSuppressedCounts(project.id)
  return suppression
}

export async function unsuppressFinding(userId: string, slug: string, id: string) {
  const project = await requireAccessibleProject(userId, slug)
  const result = await prisma.findingSuppression.deleteMany({
    where: { id, projectId: project.id },
  })
  if (result.count > 0) await refreshLatestSuppressedCounts(project.id)
  return { removed: result.count }
}
