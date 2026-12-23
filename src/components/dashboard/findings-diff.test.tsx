import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FindingsDiff } from './findings-diff'
import type { AnalysisDiff } from '@/lib/analysis-diff'

afterEach(() => {
  cleanup()
})

const diff: AnalysisDiff = {
  scores: [
    { key: 'overall', label: 'Overall', previous: 70, current: 76, delta: 6 },
    { key: 'security', label: 'Security', previous: 90, current: 88, delta: -2 },
  ],
  newFindings: [
    {
      id: 'f-new',
      ruleId: 'secret-github-token',
      category: 'security',
      severity: 'critical',
      title: 'Possible GitHub token committed',
      file: 'src/a.ts',
      line: 12,
    },
  ],
  resolvedFindings: [
    {
      id: 'f-old',
      ruleId: 'dead-exports',
      category: 'techDebt',
      severity: 'info',
      title: 'Unused export',
      file: 'src/b.ts',
    },
  ],
  unchangedCount: 3,
}

describe('FindingsDiff', () => {
  it('shows new findings and resolved findings', () => {
    render(<FindingsDiff diff={diff} />)

    expect(screen.getByText('New (1)')).toBeDefined()
    expect(screen.getByText('Resolved (1)')).toBeDefined()
    expect(screen.getByText('Possible GitHub token committed')).toBeDefined()
    expect(screen.getByText('Unused export')).toBeDefined()
  })

  it('reports when nothing changed besides unchanged findings', () => {
    render(<FindingsDiff diff={{ scores: [], newFindings: [], resolvedFindings: [], unchangedCount: 4 }} />)

    expect(screen.getByText(/No finding changes since the previous scan/)).toBeDefined()
  })
})
