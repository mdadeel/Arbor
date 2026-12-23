import { describe, expect, it } from 'vitest'
import { buildAnalysisDiff } from './analysis-diff'

const baseReport = {
  id: 'a1',
  overallScore: 70,
  architectureScore: 80,
  techDebtScore: 60,
  performanceScore: null,
  documentationScore: 50,
  securityScore: 90,
  designSystemScore: 65,
  findings: [],
}

const finding = {
  id: 'secret-github-token-src/a.ts-12',
  ruleId: 'secret-github-token',
  category: 'security',
  severity: 'critical',
  title: 'Possible GitHub token committed',
  file: 'src/a.ts',
  line: 12,
}

describe('buildAnalysisDiff', () => {
  it('computes score deltas and keeps null scores as null deltas', () => {
    const diff = buildAnalysisDiff(baseReport, {
      ...baseReport,
      id: 'a2',
      overallScore: 76,
      techDebtScore: 55,
      performanceScore: 80,
    })

    const overall = diff.scores.find((s) => s.key === 'overall')
    expect(overall).toMatchObject({ previous: 70, current: 76, delta: 6 })
    expect(diff.scores.find((s) => s.key === 'techDebt')?.delta).toBe(-5)
    expect(diff.scores.find((s) => s.key === 'performance')).toMatchObject({
      previous: null,
      current: 80,
      delta: null,
    })
  })

  it('detects new and resolved findings by rule, file and line', () => {
    const resolved = { ...finding, id: 'old', ruleId: 'dead-exports', file: 'src/b.ts', line: 3 }
    const diff = buildAnalysisDiff(
      { ...baseReport, findings: [finding, resolved] },
      { ...baseReport, id: 'a2', findings: [finding] }
    )

    expect(diff.newFindings).toEqual([])
    expect(diff.resolvedFindings).toEqual([resolved])
    expect(diff.unchangedCount).toBe(1)

    const added = buildAnalysisDiff(
      { ...baseReport, findings: [] },
      { ...baseReport, id: 'a2', findings: [finding] }
    )
    expect(added.newFindings).toEqual([finding])
    expect(added.resolvedFindings).toEqual([])
  })

  it('treats duplicate findings as a multiset', () => {
    const diff = buildAnalysisDiff(
      { ...baseReport, findings: [finding] },
      { ...baseReport, id: 'a2', findings: [finding, finding] }
    )
    expect(diff.newFindings).toHaveLength(1)
    expect(diff.unchangedCount).toBe(1)
    expect(diff.resolvedFindings).toEqual([])
  })

  it('accepts null findings arrays', () => {
    const diff = buildAnalysisDiff(
      { ...baseReport, findings: null },
      { ...baseReport, id: 'a2', findings: null }
    )
    expect(diff.newFindings).toEqual([])
    expect(diff.resolvedFindings).toEqual([])
  })

  it('matches large files across report versions', () => {
    const report = (finding: object) => ({ ...baseReport, findings: [{ category: 'techDebt', file: 'lib/rules.ts', ...finding }] }) as never
    const diff = buildAnalysisDiff(
      report({ id: 'huge-file-lib/rules.ts', ruleId: 'huge-file-*' }),
      report({ id: 'huge-file-lib/rules.ts' })
    )
    expect(diff).toMatchObject({ newFindings: [], resolvedFindings: [], unchangedCount: 1 })
  })
})
