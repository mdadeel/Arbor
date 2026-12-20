import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AnalysisDiffCard } from './analysis-diff-card'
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

describe('AnalysisDiffCard', () => {
  it('renders nothing when there is no previous scan', () => {
    const view = render(<AnalysisDiffCard diff={null} />)
    expect(view.container.textContent).toBe('')
  })

  it('shows score deltas, new findings and resolved findings', () => {
    render(<AnalysisDiffCard diff={diff} />)

    expect(screen.getByText('Changes since previous scan')).toBeDefined()
    expect(screen.getByText('+6')).toBeDefined()
    expect(screen.getByText('-2')).toBeDefined()
    expect(screen.getByText('New findings (1)')).toBeDefined()
    expect(screen.getByText('Resolved findings (1)')).toBeDefined()
    expect(screen.getByText('Possible GitHub token committed')).toBeDefined()
    expect(screen.getByText('Unused export')).toBeDefined()
  })

  it('reports when nothing changed besides unchanged findings', () => {
    render(<AnalysisDiffCard diff={{ scores: [], newFindings: [], resolvedFindings: [], unchangedCount: 4 }} />)

    expect(screen.getByText(/No finding changes since the previous scan/)).toBeDefined()
  })
})
