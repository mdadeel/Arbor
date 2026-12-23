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
  initialPrChecks: false,
}

describe('WorkflowCard', () => {
  it('saves schedule changes with the selected cadence', async () => {
    const onSaveSchedule = vi.fn().mockResolvedValue(undefined)
    render(<WorkflowCard {...baseProps} onSaveSchedule={onSaveSchedule} onSetPrChecks={vi.fn()} />)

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
        onSetPrChecks={vi.fn()}
      />
    )

    expect(screen.getByText(/Next scan: 2026-12-21/)).toBeTruthy()
    expect(screen.getByText(/Last scheduled scan: 2026-12-20/)).toBeTruthy()
  })

  it('turns PR checks on and off', async () => {
    const onSetPrChecks = vi.fn().mockResolvedValue(undefined)
    render(<WorkflowCard {...baseProps} onSaveSchedule={vi.fn()} onSetPrChecks={onSetPrChecks} />)
    const toggle = screen.getByLabelText('Pull request checks') as HTMLInputElement

    fireEvent.click(toggle)
    expect(await screen.findByText('Pull request checks are on.')).toBeTruthy()
    expect(toggle.checked).toBe(true)

    fireEvent.click(toggle)
    expect(await screen.findByText('Pull request checks are off.')).toBeTruthy()
    expect(onSetPrChecks.mock.calls).toEqual([[true], [false]])
  })

  it('leaves PR checks off when GitHub refuses', async () => {
    const onSetPrChecks = vi.fn().mockRejectedValue(new Error('Give Arbor access to a/b first'))
    render(<WorkflowCard {...baseProps} onSaveSchedule={vi.fn()} onSetPrChecks={onSetPrChecks} />)

    fireEvent.click(screen.getByLabelText('Pull request checks'))

    expect((await screen.findByRole('alert')).textContent).toContain('Give Arbor access')
    expect((screen.getByLabelText('Pull request checks') as HTMLInputElement).checked).toBe(false)
  })

  it('surfaces errors as an alert', async () => {
    const onSaveSchedule = vi.fn().mockRejectedValue(new Error('GitHub denied webhook management'))
    render(<WorkflowCard {...baseProps} onSaveSchedule={onSaveSchedule} onSetPrChecks={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }))

    expect((await screen.findByRole('alert')).textContent).toContain('GitHub denied webhook management')
  })

  it('disables PR check setup when the server has no webhook secret', () => {
    render(
      <WorkflowCard
        {...baseProps}
        prChecksAvailable={false}
        onSaveSchedule={vi.fn()}
        onSetPrChecks={vi.fn()}
      />
    )

    const toggle = screen.getByLabelText('Pull request checks') as HTMLInputElement
    expect(toggle.disabled).toBe(true)
    expect(screen.getByText(/GITHUB_WEBHOOK_SECRET/)).toBeTruthy()
  })
})
