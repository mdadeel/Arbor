import { getProjectScanPresentation, type ProjectLikeForStatus } from '@/lib/analysis-status'

export interface AttentionItem {
  slug: string
  name: string
  /** `unknown` means never scanned: not known to be failing. */
  level: 'critical' | 'warning' | 'unknown'
  reasons: string[]
  href: string
}

type AttentionProject = ProjectLikeForStatus & { slug: string; name: string; latestScores: unknown }

const LEVEL_ORDER = { critical: 0, warning: 1, unknown: 2 }

/** One row per project that needs someone, worst first, with every reason on it. */
export function attentionList(projects: AttentionProject[], criticalByProject: Record<string, number>): AttentionItem[] {
  return projects
    .flatMap((project): AttentionItem[] => {
      const { slug, name } = project
      const scan = getProjectScanPresentation(project)
      const score = (project.latestScores as { overall?: number | null } | null)?.overall
      const critical = criticalByProject[slug] ?? 0
      const reasons: string[] = []

      if (critical > 0) reasons.push(`${critical} critical security ${critical === 1 ? 'finding' : 'findings'} open`)
      if (scan.isFailed) reasons.push('The latest scan failed')
      if (scan.isDelayed) reasons.push(`A scan has been waiting for ${scan.formattedWait}`)
      if (score != null && score < 80) reasons.push(`Overall score is ${score}`)
      if (scan.state === 'never_analyzed') reasons.push('Not scanned yet')
      if (reasons.length === 0) return []

      const level =
        critical > 0 || scan.isFailed || (score != null && score < 60)
          ? 'critical'
          : scan.state === 'never_analyzed'
            ? 'unknown'
            : 'warning'
      const href = `/projects/${slug}${critical > 0 ? '?tab=findings&category=security' : ''}`
      return [{ slug, name, level, reasons, href }]
    })
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level])
}
