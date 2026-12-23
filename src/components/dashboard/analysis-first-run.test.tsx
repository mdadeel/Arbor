import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AnalysisFirstRun } from './analysis-first-run'

afterEach(() => {
  cleanup()
})

describe('AnalysisFirstRun', () => {
  it('explains the scan and starts it', () => {
    const start = vi.fn()
    render(
      <AnalysisFirstRun
        defaultBranch="main"
        repoPrivate={true}
        onStartAnalysis={start}
        isStarting={false}
      />
    )

    expect(screen.getByRole('heading', { name: 'Run the first scan' })).toBeDefined()
    expect(screen.getByText(/copies the main branch, reads the code without running it/)).toBeDefined()
    expect(screen.getByText(/this private repository/)).toBeDefined()

    const button = screen.getByRole('button', { name: /start scan/i })
    expect(button).toBeDefined()
    fireEvent.click(button)
    expect(start).toHaveBeenCalledOnce()
  })

  it('displays loading state and disables button while starting', () => {
    const start = vi.fn()
    render(
      <AnalysisFirstRun
        defaultBranch="develop"
        repoPrivate={false}
        onStartAnalysis={start}
        isStarting={true}
      />
    )

    const button = screen.getByRole('button')
    expect(button).toBeDefined()
    expect(button.textContent).toContain('Starting scan')
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })

  it('renders inline startup error if present', () => {
    render(
      <AnalysisFirstRun
        defaultBranch="develop"
        repoPrivate={false}
        onStartAnalysis={vi.fn()}
        isStarting={false}
        startError="Daily analysis quota exhausted for this workspace"
      />
    )

    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Daily analysis quota exhausted for this workspace')
  })
})
