import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ActionPlanCard } from './action-plan-card'

afterEach(() => {
  cleanup()
})

const plan = {
  summary: 'Focus on credentials first.',
  priorities: [{ title: 'Remove committed token', why: 'Credential exposure', firstStep: 'Rotate token' }],
  refactorIdeas: ['Split large files'],
  quickWins: ['Delete dead export'],
}

describe('ActionPlanCard', () => {
  it('renders nothing when no AI key is configured', () => {
    const view = render(
      <ActionPlanCard configured={false} plan={null} pending={false} error={null} onGenerate={() => {}} />
    )
    expect(view.container.textContent).toBe('')
  })

  it('generates a plan on demand and renders the result', () => {
    const onGenerate = vi.fn()
    const { rerender } = render(
      <ActionPlanCard configured plan={null} pending={false} error={null} onGenerate={onGenerate} />
    )

    fireEvent.click(screen.getByText('Generate AI action plan'))
    expect(onGenerate).toHaveBeenCalledTimes(1)

    rerender(<ActionPlanCard configured plan={plan} pending={false} error={null} onGenerate={onGenerate} />)
    expect(screen.getByText('Focus on credentials first.')).toBeDefined()
    expect(screen.getByText('Remove committed token')).toBeDefined()
    expect(screen.getByText('Rotate token')).toBeDefined()
    expect(screen.getByText('Split large files')).toBeDefined()
    expect(screen.getByText('Delete dead export')).toBeDefined()
    expect(screen.getByText('Regenerate plan')).toBeDefined()
  })

  it('shows provider errors as an alert', () => {
    render(
      <ActionPlanCard configured plan={null} pending={false} error="AI provider request failed" onGenerate={() => {}} />
    )
    expect(screen.getByRole('alert').textContent).toContain('AI provider request failed')
  })
})
