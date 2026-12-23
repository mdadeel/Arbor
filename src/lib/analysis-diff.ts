import { findingRuleId, type FindingMetaInput } from '@/lib/finding-meta'

export interface DiffFinding extends FindingMetaInput {
  severity?: string
  file?: string
  line?: number
}

export interface DiffReport {
  id?: string
  overallScore: number | null
  architectureScore: number | null
  techDebtScore: number | null
  performanceScore: number | null
  documentationScore: number | null
  securityScore: number | null
  designSystemScore: number | null
  findings: readonly DiffFinding[] | null
}

export interface ScoreDelta {
  key: string
  label: string
  previous: number | null
  current: number | null
  /** `current - previous`, or null when either score is unset. */
  delta: number | null
}

export interface AnalysisDiff {
  scores: ScoreDelta[]
  newFindings: DiffFinding[]
  resolvedFindings: DiffFinding[]
  unchangedCount: number
}

const SCORE_FIELDS: Array<[string, string, keyof DiffReport]> = [
  ['overall', 'Overall', 'overallScore'],
  ['architecture', 'Architecture', 'architectureScore'],
  ['techDebt', 'Tech debt', 'techDebtScore'],
  ['performance', 'Performance', 'performanceScore'],
  ['documentation', 'Documentation', 'documentationScore'],
  ['security', 'Security', 'securityScore'],
  ['designSystem', 'Design system', 'designSystemScore'],
]

function findingKey(finding: DiffFinding): string {
  // Older reports store this rule as "huge-file-*", newer ones as "huge-file-<path>".
  const rule = findingRuleId(finding).replace(/^huge-file-.*/, 'huge-file')
  return `${rule}|${finding.file ?? ''}|${finding.line ?? ''}`
}

/**
 * Compare two completed reports. Findings are matched by rule id, file and
 * line as a multiset, so duplicated findings are compared by count.
 */
export function buildAnalysisDiff(previous: DiffReport, current: DiffReport): AnalysisDiff {
  const scores: ScoreDelta[] = SCORE_FIELDS.map(([key, label, field]) => {
    const prev = previous[field] as number | null
    const curr = current[field] as number | null
    return {
      key,
      label,
      previous: prev,
      current: curr,
      delta: prev != null && curr != null ? curr - prev : null,
    }
  })

  const previousFindings = previous.findings ?? []
  const currentFindings = current.findings ?? []
  const remaining = new Map<string, number>()
  for (const finding of previousFindings) {
    const key = findingKey(finding)
    remaining.set(key, (remaining.get(key) ?? 0) + 1)
  }

  const newFindings: DiffFinding[] = []
  let unchangedCount = 0
  for (const finding of currentFindings) {
    const key = findingKey(finding)
    const count = remaining.get(key) ?? 0
    if (count > 0) {
      remaining.set(key, count - 1)
      unchangedCount++
    } else {
      newFindings.push(finding)
    }
  }

  const resolvedFindings = previousFindings.filter((finding) => {
    const key = findingKey(finding)
    const count = remaining.get(key) ?? 0
    if (count <= 0) return false
    remaining.set(key, count - 1)
    return true
  })

  return { scores, newFindings, resolvedFindings, unchangedCount }
}
