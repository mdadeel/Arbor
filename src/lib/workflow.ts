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

type CheckFinding = { id?: string; ruleId?: string; severity: string; file?: string }

/** Critical findings beyond what the baseline already had for the same rule and file. */
function newCriticalCount(findings: readonly CheckFinding[], baseline: readonly CheckFinding[]): number {
  // Line numbers are ignored: moving existing code must not fail a contributor's PR.
  const key = (finding: CheckFinding) => `${finding.ruleId ?? finding.id}|${finding.file ?? ''}`
  const known = new Map<string, number>()
  for (const finding of baseline) {
    if (finding.severity === 'critical') known.set(key(finding), (known.get(key(finding)) ?? 0) + 1)
  }
  let added = 0
  for (const finding of findings) {
    if (finding.severity !== 'critical') continue
    const left = known.get(key(finding)) ?? 0
    if (left > 0) known.set(key(finding), left - 1)
    else added++
  }
  return added
}

/**
 * Deterministic PR check policy: fail when the PR adds a critical finding.
 * Without a default-branch report to compare with, any critical finding fails.
 */
export function evaluatePullRequestCheck(input: {
  overallScore: number | null
  findings: readonly CheckFinding[]
  baseline?: readonly CheckFinding[] | null
}): PullRequestCheckResult {
  const critical = input.findings.filter((finding) => finding.severity === 'critical').length
  const warnings = input.findings.filter((finding) => finding.severity === 'warning').length
  const added = input.baseline ? newCriticalCount(input.findings, input.baseline) : critical
  const score = typeof input.overallScore === 'number' ? `${input.overallScore}/100` : 'n/a'
  const criticalText = input.baseline ? `${added} new critical (${critical} total)` : `${critical} critical`
  const description = pullRequestCheckDescription(
    `Score ${score} · ${criticalText} · ${warnings} warning${warnings === 1 ? '' : 's'}`
  )
  return { state: added > 0 ? 'failure' : 'success', description }
}
