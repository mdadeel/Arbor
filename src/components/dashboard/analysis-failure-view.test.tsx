import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AnalysisFailureView } from './analysis-failure-view'

afterEach(() => {
  cleanup()
})

describe('AnalysisFailureView', () => {
  it('renders timeout failure explanation, scan again action, and previous report note', () => {
    const retry = vi.fn()

    render(
      <AnalysisFailureView
        errorMessage="Scan execution timed out after 900000ms."
        analysisId="scan-err-1"
        branch="main"
        hasPreviousReport={true}
        onRetryNewAnalysis={retry}
        isRetrying={false}
      />
    )

    expect(screen.getByText('The latest scan failed')).toBeDefined()
    expect(screen.getByText(/Analysis timed out before completing inspection/i)).toBeDefined()

    const retryBtn = screen.getByRole('button', { name: /scan again/i })
    fireEvent.click(retryBtn)
    expect(retry).toHaveBeenCalledOnce()

    expect(screen.getByText(/last completed report is still shown below/i)).toBeDefined()

    expect(screen.getByText(/scan-err-1/)).toBeDefined()
  })

  it('renders GitHub accounts link for authentication or permission failures', () => {
    render(
      <AnalysisFailureView
        errorMessage="Bad credentials (401) encountered while accessing repository."
        analysisId="scan-auth-1"
        branch="main"
        hasPreviousReport={false}
        onRetryNewAnalysis={vi.fn()}
        isRetrying={false}
      />
    )

    expect(screen.getByText(/GitHub authentication was rejected/i)).toBeDefined()
    const link = screen.getByRole('link', { name: /manage github accounts/i })
    expect(link).toBeDefined()
    expect(link.getAttribute('href')).toBe('/settings?tab=connections')
  })
})
