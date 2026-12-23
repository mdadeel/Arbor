import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SuppressedFindings } from './suppressed-findings'

afterEach(() => {
  cleanup()
})

describe('SuppressedFindings', () => {
  it('renders nothing when there are no suppressions', () => {
    const view = render(<SuppressedFindings suppressions={[]} onRestore={() => {}} />)
    expect(view.container.textContent).toBe('')
  })

  it('lists rule scope and restores a suppression', () => {
    const onRestore = vi.fn()
    render(
      <SuppressedFindings
        suppressions={[
          { id: 's1', ruleId: 'secret-github-token', file: '', reason: 'fixture' },
          { id: 's2', ruleId: 'a11y-img-alt', file: 'src/demo.tsx' },
        ]}
        onRestore={onRestore}
      />
    )

    expect(screen.getByText('Suppressed findings').nextElementSibling?.textContent).toBe('2')
    expect(screen.getByText('All files')).toBeDefined()
    expect(screen.getByText('src/demo.tsx')).toBeDefined()
    expect(screen.getByText('fixture')).toBeDefined()

    fireEvent.click(screen.getAllByText('Restore')[0])
    expect(onRestore).toHaveBeenCalledWith('s1')
  })
})
