import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { WorkflowCard } from './workflow-card'

afterEach(() => cleanup())

const baseProps = {
  initialEnabled: false,
  initialCadence: 'weekly' as const,
  nextScanAt: null,
  lastScheduledScanAt: null,
  prChecksAvailable: true,
}

describe('WorkflowCard', () => {
  it('saves schedule changes with the selected cadence', async () => {
    const onSaveSchedule = vi.fn().mockResolvedValue(undefined)
    render(<WorkflowCard {...baseProps} onSaveSchedule={onSaveSchedule} onEnablePrChecks={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Scheduled re-scans'))
    fireEvent.change(screen.getByLabelText('Scan cadence'), { target: { value: 'daily' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }))

    await waitFor(() =>
      expect(onSaveSchedule).toHaveBeenCalledWith({ enabled: true, cadence: 'daily' })
    )
    expect(await screen.findByText('Schedule saved.')).toBeTruthy()
  })

  it('shows next and last scheduled scan dates', () => {
    render(
      <WorkflowCard
        {...baseProps}
        initialEnabled
        nextScanAt="2026-12-21T10:00:00.000Z"
        lastScheduledScanAt="2026-12-20T10:00:00.000Z"
        onSaveSchedule={vi.fn()}
        onEnablePrChecks={vi.fn()}
      />
    )

    expect(screen.getByText(/Next scan: 2026-12-21/)).toBeTruthy()
    expect(screen.getByText(/Last scheduled scan: 2026-12-20/)).toBeTruthy()
  })

  it('connects PR checks and reports success', async () => {
    const onEnablePrChecks = vi.fn().mockResolvedValue({ created: true, url: 'https://arbor.example/api/github/webhook' })
    render(<WorkflowCard {...baseProps} onSaveSchedule={vi.fn()} onEnablePrChecks={onEnablePrChecks} />)

    fireEvent.click(screen.getByRole('button', { name: 'Set up PR checks' }))

    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      expect.stringContaining('PR checks connected')
    )
    expect(onEnablePrChecks).toHaveBeenCalledTimes(1)
  })

  it('surfaces errors as an alert', async () => {
    const onSaveSchedule = vi.fn().mockRejectedValue(new Error('GitHub denied webhook management'))
    render(<WorkflowCard {...baseProps} onSaveSchedule={onSaveSchedule} onEnablePrChecks={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }))

    expect((await screen.findByRole('alert')).textContent).toContain('GitHub denied webhook management')
  })

  it('disables PR check setup when the server has no webhook secret', () => {
    render(
      <WorkflowCard
        {...baseProps}
        prChecksAvailable={false}
        onSaveSchedule={vi.fn()}
        onEnablePrChecks={vi.fn()}
      />
    )

    const button = screen.getByRole('button', { name: 'Set up PR checks' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getByText(/GITHUB_WEBHOOK_SECRET/)).toBeTruthy()
  })
})
