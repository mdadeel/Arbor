import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HotspotCard } from './hotspot-card'
import type { HotspotEntry } from '@/server/analysis/types'

afterEach(() => {
  cleanup()
})

const hotspots: HotspotEntry[] = [
  {
    file: 'src/server/services/analysis-runner.ts',
    churn: 8,
    linesChanged: 300,
    cyclomaticComplexity: 24,
    loc: 221,
    score: 192,
    tier: 'high',
  },
  {
    file: 'src/lib/hotspots.ts',
    churn: 2,
    linesChanged: 80,
    cyclomaticComplexity: 5,
    loc: 100,
    score: 10,
    tier: 'low',
  },
]

describe('HotspotCard', () => {
  it('renders nothing when there are no hotspots', () => {
    expect(render(<HotspotCard hotspots={null} />).container.textContent).toBe('')
    expect(render(<HotspotCard hotspots={[]} />).container.textContent).toBe('')
  })

  it('shows churn, complexity, score, tier and a history caveat per hotspot', () => {
    render(<HotspotCard hotspots={hotspots} />)

    expect(screen.getByText('Churn × complexity hotspots')).toBeDefined()
    expect(screen.getByText('src/server/services/analysis-runner.ts')).toBeDefined()
    expect(screen.getByText('src/lib/hotspots.ts')).toBeDefined()
    expect(screen.getByText(/8 commits × complexity 24 · 221 LOC · score 192/)).toBeDefined()
    expect(screen.getByText('high')).toBeDefined()
    expect(screen.getByText('low')).toBeDefined()
    expect(screen.getByText(/Based on up to 100 recent commits/)).toBeDefined()
  })
})
