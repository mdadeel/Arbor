import { findingRuleId, type FindingMetaInput } from '@/lib/finding-meta'

export interface SuppressionRule {
  ruleId: string
  /** Empty string suppresses the rule for every file in the project. */
  file: string
}

type SuppressibleFinding = FindingMetaInput & { file?: string }

/**
 * A suppression hides a finding when the rule ids match and either the
 * suppression is project-wide (`file === ''`) or the finding has the same file.
 * Findings without a file can only be hidden by a project-wide suppression.
 */
export function isFindingSuppressed(
  finding: SuppressibleFinding,
  suppressions: readonly SuppressionRule[]
): boolean {
  const ruleId = findingRuleId(finding)
  return suppressions.some(
    (suppression) =>
      suppression.ruleId === ruleId &&
      (suppression.file === '' || (finding.file != null && suppression.file === finding.file))
  )
}

export function filterSuppressedFindings<T extends SuppressibleFinding>(
  findings: readonly T[],
  suppressions: readonly SuppressionRule[]
): T[] {
  if (suppressions.length === 0) return [...findings]
  return findings.filter((finding) => !isFindingSuppressed(finding, suppressions))
}

/** Safe adapter for the JSON `findings` column: non-arrays become empty lists. */
export function filterStoredFindings<T extends SuppressibleFinding>(
  json: unknown,
  suppressions: readonly SuppressionRule[]
): T[] {
  if (!Array.isArray(json)) return []
  return filterSuppressedFindings(json as T[], suppressions)
}
