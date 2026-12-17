import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import React from 'react'
import { ScoreBadge, getScoreColor } from './score-badge'
import { SummaryBar } from './summary-bar'
import { TechStackBadge, TechStackGroup } from './tech-stack-badge'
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

describe('SummaryBar', () => {
  it('renders all 4 metrics properly', () => {
    render(
      <SummaryBar
        counts={{
          total: 10,
          healthy: 6,
          warning: 3,
          error: 1,
          unscanned: 0,
        }}
      />
    )
    expect(screen.getByText('10')).toBeDefined()
    expect(screen.getByText('6')).toBeDefined()
    expect(screen.getByText('3')).toBeDefined()
    expect(screen.getByText('1')).toBeDefined()
  })
})

describe('TechStackBadge', () => {
  it('renders individual badges and groups', () => {
    render(<TechStackGroup items={['Next.js', 'TypeScript', null, 'PostgreSQL']} />)
    expect(screen.getByText('Next.js')).toBeDefined()
    expect(screen.getByText('TypeScript')).toBeDefined()
    expect(screen.getByText('PostgreSQL')).toBeDefined()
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
    ['queued', 'Queued'],
    ['cloning', 'Preparing repository'],
    ['analyzing', 'Inspecting codebase'],
  ])('shows a live progress state for %s analyses', (status, stage) => {
    const view = render(<AnalysisProgress status={status} />)
    const content = view.container.textContent ?? ''
    expect(view.container.querySelector('[role="status"]')).not.toBeNull()
    expect(content).toContain(status === 'queued' ? 'Waiting to start' : 'Analysis in progress')
    expect(content).toContain(stage)
    expect(content).toContain('No percentage or completion time is estimated')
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
