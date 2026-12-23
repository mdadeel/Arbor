import { describe, expect, it } from 'vitest'
import { generateSarifReport } from './sarif'

const project = {
  id: 'proj-1',
  slug: 'arbor',
  name: 'Arbor Core',
  repoFullName: 'arbor/arbor-core',
  defaultBranch: 'main',
  repoUrl: 'https://github.com/arbor/arbor-core',
  description: 'Developer portal architecture engine',
}

const analysis = {
  id: 'an-1',
  status: 'completed',
  branch: 'main',
  commitSha: 'abcdef1234567890',
  overallScore: 88,
  createdAt: '2026-09-18T10:00:00.000Z',
  findings: [
    {
      id: 'f-1',
      category: 'techDebt',
      ruleId: 'large-file',
      title: 'Large file',
      detail: 'File exceeds 500 lines',
      recommendation: 'Split the file into modules',
      severity: 'warning' as const,
      file: 'src/big.ts',
      line: 520,
    },
    {
      id: 'f-2',
      category: 'techDebt',
      ruleId: 'large-file',
      title: 'Large file (duplicate rule)',
      detail: 'Another file exceeds 500 lines',
      severity: 'info' as const,
      file: 'src/huge.ts',
    },
    {
      id: 'f-3',
      category: 'security',
      ruleId: 'hardcoded-secret',
      title: 'Hardcoded "secret"',
      detail: 'Found line 1\nLine 2',
      severity: 'critical' as const,
      file: 'src/secret.ts',
      line: 0,
    },
    {
      id: 'f-4',
      category: 'architecture',
      ruleId: 'no-entrypoint',
      title: 'No entrypoint',
      detail: 'Could not find an entrypoint',
      severity: 'info' as const,
    },
  ],
}

describe('generateSarifReport', () => {
  it('emits a SARIF 2.1.0 log with Arbor driver metadata', () => {
    const parsed = JSON.parse(generateSarifReport(project, analysis))

    expect(parsed.version).toBe('2.1.0')
    expect(parsed.$schema).toBe('https://json.schemastore.org/sarif-2.1.0.json')
    expect(parsed.runs).toHaveLength(1)
    expect(parsed.runs[0].tool.driver).toMatchObject({
      name: 'Arbor',
      version: '1.0.0',
      informationUri: project.repoUrl,
    })
  })

  it('dedupes rules by rule id and references them with a valid ruleIndex', () => {
    const parsed = JSON.parse(generateSarifReport(project, analysis))
    const run = parsed.runs[0]

    expect(run.tool.driver.rules.map((rule: { id: string }) => rule.id)).toEqual([
      'large-file',
      'hardcoded-secret',
      'no-entrypoint',
    ])
    expect(run.tool.driver.rules[0].shortDescription.text).toBe('Large file')
    expect(run.results).toHaveLength(4)
    expect(run.results.map((result: { ruleIndex: number }) => result.ruleIndex)).toEqual([0, 0, 1, 2])
    for (const result of run.results) {
      expect(run.tool.driver.rules[result.ruleIndex].id).toBe(result.ruleId)
    }
  })

  it('maps severities to SARIF levels and includes messages, locations, and fingerprints', () => {
    const parsed = JSON.parse(generateSarifReport(project, analysis))
    const [warning, info, critical, global] = parsed.runs[0].results

    expect(warning.level).toBe('warning')
    expect(warning.message.text).toContain('Large file')
    expect(warning.message.text).toContain('File exceeds 500 lines')
    expect(warning.message.text).toContain('Split the file into modules')
    expect(warning.locations).toEqual([
      {
        physicalLocation: {
          artifactLocation: { uri: 'src/big.ts' },
          region: { startLine: 520 },
        },
      },
    ])
    expect(warning.partialFingerprints).toEqual({ arborFindingId: 'f-1' })

    expect(info.level).toBe('note')
    expect(info.locations[0].physicalLocation.region.startLine).toBe(1)

    expect(critical.level).toBe('error')
    expect(critical.locations[0].physicalLocation.region.startLine).toBe(1)
    expect(critical.message.text).toContain('Found line 1\nLine 2')

    expect(global.locations).toBeUndefined()
    expect(global.message.text).toContain('Could not find an entrypoint')
  })

  it('handles an analysis with no findings', () => {
    const parsed = JSON.parse(generateSarifReport(project, { ...analysis, findings: null }))

    expect(parsed.runs[0].tool.driver.rules).toEqual([])
    expect(parsed.runs[0].results).toEqual([])
  })
})
