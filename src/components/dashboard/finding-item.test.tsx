import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FindingItem, type FindingData } from './finding-item'

afterEach(() => {
  cleanup()
})

const finding: FindingData = {
  id: 'secret-github-token-1',
  ruleId: 'secret-github-token',
  category: 'security',
  severity: 'critical',
  title: 'Possible GitHub token committed',
  detail: 'A value matching this pattern was found in source text.',
  file: 'src/config.ts',
  line: 12,
}

const openMenu = () => fireEvent.keyDown(screen.getByRole('button', { name: /more actions/i, hidden: true }), { key: 'Enter' })

describe('FindingItem metadata', () => {
  it('renders the rule and the detection method for every finding', () => {
    render(<FindingItem finding={finding} />)

    expect(screen.getByText('Detected by')).toBeDefined()
    expect(screen.getByText('Pattern match')).toBeDefined()
    expect(screen.getByText('Rule')).toBeDefined()
    expect(screen.getByText('secret-github-token')).toBeDefined()
  })

  it('falls back to the finding id and category method when no rule is stored', () => {
    render(
      <FindingItem
        finding={{ ...finding, id: 'mystery-1', ruleId: undefined, category: 'techDebt', severity: 'warning' }}
      />
    )

    expect(screen.getByText('mystery-1')).toBeDefined()
    expect(screen.getByText('Static heuristics')).toBeDefined()
  })
})

describe('FindingItem suppression', () => {
  it('offers to suppress the rule for the finding file', () => {
    const onSuppress = vi.fn()
    render(<FindingItem finding={finding} onSuppress={onSuppress} />)

    openMenu()
    fireEvent.click(screen.getByText('Suppress in file'))
    expect(onSuppress).toHaveBeenCalledTimes(1)
  })

  it('offers to suppress the rule project-wide for findings without a file', () => {
    const onSuppress = vi.fn()
    render(
      <FindingItem
        finding={{ ...finding, file: undefined, id: 'dead-exports' }}
        onSuppress={onSuppress}
      />
    )

    openMenu()
    fireEvent.click(screen.getByText('Suppress rule'))
    expect(onSuppress).toHaveBeenCalledTimes(1)
  })

  it('does not render a suppress button when no handler is provided', () => {
    render(<FindingItem finding={finding} />)
    expect(screen.queryByText('Suppress in file')).toBeNull()
  })
})

describe('FindingItem AI suggestion', () => {
  const suggestion = {
    verdict: 'likely_issue' as const,
    summary: 'The token looks real.',
    steps: ['Rotate the token', 'Remove it from source'],
    exampleFix: 'const token = process.env.GITHUB_TOKEN',
    caveats: ['Verify the token is revoked.'],
  }

  it('requests an AI suggestion and renders verdict, steps and caveats', () => {
    const onAiSuggestion = vi.fn()
    const { rerender } = render(
      <FindingItem finding={finding} onAiSuggestion={onAiSuggestion} />
    )

    fireEvent.click(screen.getByText('AI suggestion'))
    expect(onAiSuggestion).toHaveBeenCalledTimes(1)

    rerender(<FindingItem finding={finding} onAiSuggestion={onAiSuggestion} aiSuggestion={suggestion} />)
    expect(screen.getByText('AI suggestion — advisory only')).toBeDefined()
    expect(screen.getByText('Likely issue')).toBeDefined()
    expect(screen.getByText('The token looks real.')).toBeDefined()
    expect(screen.getByText('Rotate the token')).toBeDefined()
    expect(screen.getByText('Verify the token is revoked.')).toBeDefined()
  })
})
