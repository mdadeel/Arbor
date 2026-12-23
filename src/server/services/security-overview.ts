import { prisma } from '@/lib/prisma'
import { filterStoredFindings } from '@/lib/finding-suppression'
import type { Finding } from '@/server/analysis/types'

const MAX_LISTED = 8

export interface SecurityIssue {
  project: { slug: string; name: string }
  title: string
  severity: Finding['severity']
  file: string | null
  line: number | null
}

export interface SecurityOverview {
  total: number
  critical: number
  affectedProjects: number
  /** Projects with a completed scan; the rest are unknown, not safe. */
  scannedProjects: number
  /** Open critical security findings by project slug. */
  criticalByProject: Record<string, number>
  issues: SecurityIssue[]
}

const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 }

/** Open security findings across the newest default-branch report of every active project. */
export async function getSecurityOverview(userId: string): Promise<SecurityOverview> {
  const projects = await prisma.project.findMany({
    where: { userId, status: 'active' },
    select: {
      slug: true,
      name: true,
      suppressions: { select: { ruleId: true, file: true } },
      analyses: {
        where: { status: 'completed', pullRequestNumber: null },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { findings: true },
      },
    },
  })

  const issues = projects.flatMap((project) =>
    filterStoredFindings<Finding>(project.analyses[0]?.findings, project.suppressions)
      .filter((finding) => finding.category === 'security')
      .map((finding) => ({
        project: { slug: project.slug, name: project.name },
        title: finding.title,
        severity: finding.severity,
        file: finding.file ?? null,
        line: finding.line ?? null,
      }))
  )
  issues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])

  const criticalByProject: Record<string, number> = {}
  for (const issue of issues) {
    if (issue.severity === 'critical') {
      criticalByProject[issue.project.slug] = (criticalByProject[issue.project.slug] ?? 0) + 1
    }
  }

  return {
    criticalByProject,
    total: issues.length,
    critical: issues.filter((issue) => issue.severity === 'critical').length,
    affectedProjects: new Set(issues.map((issue) => issue.project.slug)).size,
    scannedProjects: projects.filter((project) => project.analyses.length > 0).length,
    issues: issues.slice(0, MAX_LISTED),
  }
}
