export const SCAN_CADENCES = ['daily', 'weekly'] as const
export type ScanCadence = (typeof SCAN_CADENCES)[number]

const CADENCE_MS: Record<ScanCadence, number> = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
}

export function isScanCadence(value: unknown): value is ScanCadence {
  return value === 'daily' || value === 'weekly'
}

export function nextScanRun(from: Date, cadence: ScanCadence): Date {
  return new Date(from.getTime() + CADENCE_MS[cadence])
}

export const PR_CHECK_CONTEXT = 'arbor/code-health'
export const PR_CHECK_DESCRIPTION_MAX = 140

export interface PullRequestCheckResult {
  state: 'success' | 'failure'
  description: string
}

export function pullRequestCheckDescription(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= PR_CHECK_DESCRIPTION_MAX) return normalized
  return `${normalized.slice(0, PR_CHECK_DESCRIPTION_MAX - 1)}…`
}

/**
 * Deterministic PR check policy: fail on any critical finding, otherwise pass.
 * The score and warning count are included in the commit status description.
 */
export function evaluatePullRequestCheck(input: {
  overallScore: number | null
  findings: ReadonlyArray<{ severity: string }>
}): PullRequestCheckResult {
  const critical = input.findings.filter((finding) => finding.severity === 'critical').length
  const warnings = input.findings.filter((finding) => finding.severity === 'warning').length
  const score = typeof input.overallScore === 'number' ? `${input.overallScore}/100` : 'n/a'
  const description = pullRequestCheckDescription(
    `Score ${score} · ${critical} critical · ${warnings} warning${warnings === 1 ? '' : 's'}`
  )
  return { state: critical > 0 ? 'failure' : 'success', description }
}
