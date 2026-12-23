import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Tabs } from '@/components/ui/tabs'
import { AnalysisReportNavigation } from './analysis-report-navigation'

afterEach(cleanup)

describe('analysis report navigation', () => {
  it('renders every report view', () => {
    render(
      <Tabs value="overview">
        <AnalysisReportNavigation findingsCount={4} />
      </Tabs>
    )
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Overview',
      'Findings 4',
      'Architecture',
      'Pull requests',
      'History',
      'Settings',
    ])
  })
})
