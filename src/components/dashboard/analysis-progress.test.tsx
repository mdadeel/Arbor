import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AnalysisProgress } from './analysis-progress'
import { AnalysisHistory } from './analysis-history'

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('waiting analysis experience', () => {
  it('warns about a days-old queued scan without pretending inspection is running', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-09T12:00:00Z'))
    const view = render(<AnalysisProgress status="queued" createdAt="2026-11-06T12:00:00Z" analysisId="scan-1" />)
    expect(screen.getByText('Your scan is still waiting')).toBeDefined()
    expect(screen.getByText('Waiting for 3 days.')).toBeDefined()
    expect(view.container.textContent).not.toContain('Analysis in progress')
    expect(view.container.querySelector('.animate-spin')).toBeNull()
    expect(view.container.querySelector('[aria-current="step"]')?.textContent).toContain('Queued')
    expect(view.container.textContent).toContain('scheduled processor')
  })

  it('shows queued scans as waiting rather than running', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-09T12:00:00Z'))
    render(<AnalysisProgress status="queued" createdAt="2026-11-09T11:59:30Z" />)
    expect(screen.getByText('Waiting to start')).toBeDefined()
  })

  it('does not offer delivery retry for active analysis work', () => {
    render(<AnalysisProgress status="analyzing" />)
    expect(screen.getByText('Analysis in progress')).toBeDefined()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows historical failure details even before a report has completed', () => {
    render(<AnalysisHistory analyses={[{
      id: 'scan-1', status: 'failed', branch: 'main', createdAt: '2026-11-06T12:00:00Z',
      commitSha: null, durationMs: null, overallScore: null, errorMessage: 'Repository access denied.',
    }]} />)
    expect(screen.getByText('Repository access denied.')).toBeDefined()
    expect(screen.getByRole('table')).toBeDefined()
  })
})
