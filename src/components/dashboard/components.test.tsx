import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import React from 'react'
import { ScoreBadge, getScoreColor } from './score-badge'
import { StatusBadge } from './status-badge'
import { AnalysisProgress } from './analysis-progress'
import { FindingItem } from './finding-item'

describe('ScoreBadge', () => {
  it('correctly categorizes scores into health thresholds', () => {
    expect(getScoreColor(90).label).toBe('Healthy')
    expect(getScoreColor(70).label).toBe('Good')
    expect(getScoreColor(50).label).toBe('Warning')
    expect(getScoreColor(20).label).toBe('Critical')
    expect(getScoreColor(null).label).toBe('Not analyzed')
  })

  it('renders score value or fallback dash', () => {
    const { unmount } = render(<ScoreBadge score={85} />)
    expect(screen.getByText('85')).toBeDefined()
    unmount()

    render(<ScoreBadge score={null} />)
    expect(screen.getByText('—')).toBeDefined()
  })
})

describe('StatusBadge', () => {
  it('renders status labels accurately', () => {
    render(<StatusBadge status="completed" />)
    expect(screen.getByText('Completed')).toBeDefined()
  })

  it('uses a friendly label and spinner for running analyses', () => {
    const view = render(<StatusBadge status="cloning" />)
    expect(view.container.textContent).toContain('Preparing repository')
    expect(view.container.querySelector('svg.animate-spin')).not.toBeNull()
  })
})

describe('AnalysisProgress', () => {
  it.each([
    ['queued', 'Queued', '0'],
    ['cloning', 'Check access', '0'],
    ['analyzing', 'Inspect code', '33'],
  ])('shows a live progress state for %s analyses', (status, stage, percent) => {
    const view = render(<AnalysisProgress status={status} />)
    const content = view.container.textContent ?? ''
    expect(view.container.querySelector('[role="status"]')).not.toBeNull()
    expect(content).toContain(status === 'queued' ? 'Waiting to start' : 'Analysis in progress')
    expect(content).toContain(stage)
    expect(view.container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe(percent)
  })

  it('advances with the step the worker recorded', () => {
    const { container } = render(<AnalysisProgress status="analyzing" metrics={{ progress: { step: 'save' } }} />)
    expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('83')
    expect(container.querySelector('[aria-current="step"]')?.textContent).toContain('Save report')
  })

  it('does not show a running indicator for completed analyses', () => {
    const { container } = render(<AnalysisProgress status="completed" />)
    expect(container.firstChild).toBeNull()
  })
})

describe('FindingItem', () => {
  it('renders finding title, category, and file', () => {
    render(
      <FindingItem
        finding={{
          id: 'test-1',
          category: 'architecture',
          severity: 'critical',
          title: 'Circular Dependency',
          detail: 'module A and module B import each other',
          file: 'src/lib/a.ts',
          line: 12,
        }}
      />
    )
    expect(screen.getByText('Circular Dependency')).toBeDefined()
    expect(screen.getByText('architecture')).toBeDefined()
    expect(screen.getByText('src/lib/a.ts:12')).toBeDefined()
  })
})
