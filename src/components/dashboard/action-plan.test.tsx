import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ActionPlan } from './action-plan'

afterEach(() => {
  cleanup()
})

const plan = {
  summary: 'Focus on credentials first.',
  priorities: [{ title: 'Remove committed token', why: 'Credential exposure', firstStep: 'Rotate token' }],
  refactorIdeas: ['Split large files'],
  quickWins: ['Delete dead export'],
}

describe('ActionPlan', () => {
  it('generates a plan on demand and renders the result', () => {
    const onGenerate = vi.fn()
    const { rerender } = render(
      <ActionPlan plan={null} pending={false} error={null} onGenerate={onGenerate} />
    )

    fireEvent.click(screen.getByText('Write action plan'))
    expect(onGenerate).toHaveBeenCalledTimes(1)

    rerender(<ActionPlan plan={plan} pending={false} error={null} onGenerate={onGenerate} />)
    expect(screen.getByText('Focus on credentials first.')).toBeDefined()
    expect(screen.getByText('Remove committed token')).toBeDefined()
    expect(screen.getByText('Rotate token')).toBeDefined()
    expect(screen.getByText('Split large files')).toBeDefined()
    expect(screen.getByText('Delete dead export')).toBeDefined()
    expect(screen.getByText('Write a new plan')).toBeDefined()
  })

  it('shows provider errors as an alert', () => {
    render(
      <ActionPlan plan={null} pending={false} error="AI provider request failed" onGenerate={() => {}} />
    )
    expect(screen.getByRole('alert').textContent).toContain('AI provider request failed')
  })
})
