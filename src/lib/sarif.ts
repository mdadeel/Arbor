import { findingRuleId } from '@/lib/finding-meta'
import type { ExportableAnalysis, ExportableProject } from '@/lib/export-report'

type SarifLevel = 'error' | 'warning' | 'note'

const LEVEL_BY_SEVERITY: Record<string, SarifLevel> = {
  critical: 'error',
  warning: 'warning',
  info: 'note',
}

export interface SarifRule {
  id: string
  shortDescription: { text: string }
}

export interface SarifResult {
  ruleId: string
  ruleIndex: number
  level: SarifLevel
  message: { text: string }
  locations?: Array<{
    physicalLocation: {
      artifactLocation: { uri: string }
      region: { startLine: number }
    }
  }>
  partialFingerprints: { arborFindingId: string }
}

/**
 * Generates a SARIF 2.1.0 log for a completed analysis. Global findings omit
 * `locations` (SARIF treats them as repository-level results).
 */
export function generateSarifReport(
  project: ExportableProject,
  analysis: ExportableAnalysis
): string {
  const findings = analysis.findings ?? []
  const rules: SarifRule[] = []
  const ruleIndexById = new Map<string, number>()

  for (const finding of findings) {
    const ruleId = findingRuleId(finding)
    if (ruleIndexById.has(ruleId)) continue
    ruleIndexById.set(ruleId, rules.length)
    rules.push({
      id: ruleId,
      shortDescription: { text: finding.title || ruleId },
    })
  }

  const results: SarifResult[] = findings.map((finding) => {
    const ruleId = findingRuleId(finding)
    const messageText = [finding.title, finding.detail, finding.recommendation]
      .filter((part): part is string => typeof part === 'string' && part.length > 0)
      .join('\n\n')
    const result: SarifResult = {
      ruleId,
      ruleIndex: ruleIndexById.get(ruleId) ?? 0,
      level: LEVEL_BY_SEVERITY[finding.severity] ?? 'note',
      message: { text: messageText },
      partialFingerprints: { arborFindingId: finding.id },
    }
    if (finding.file) {
      const startLine =
        typeof finding.line === 'number' && Number.isFinite(finding.line)
          ? Math.max(1, Math.floor(finding.line))
          : 1
      result.locations = [
        {
          physicalLocation: {
            artifactLocation: { uri: finding.file.replace(/\\/g, '/') },
            region: { startLine },
          },
        },
      ]
    }
    return result
  })

  return JSON.stringify(
    {
      $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'Arbor',
              version: '1.0.0',
              informationUri: project.repoUrl,
              rules,
            },
          },
          results,
        },
      ],
    },
    null,
    2
  )
}
