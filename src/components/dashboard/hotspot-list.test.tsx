import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HotspotList } from './hotspot-list'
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

describe('HotspotList', () => {
  it('renders nothing when there are no hotspots', () => {
    expect(render(<HotspotList hotspots={null} />).container.textContent).toBe('')
    expect(render(<HotspotList hotspots={[]} />).container.textContent).toBe('')
  })

  it('shows churn, complexity and size per hotspot', () => {
    render(<HotspotList hotspots={hotspots} />)

    expect(screen.getByText('src/server/services/analysis-runner.ts')).toBeDefined()
    expect(screen.getByText('src/lib/hotspots.ts')).toBeDefined()
    expect(screen.getByText(/8 commits, complexity 24, 221 lines/)).toBeDefined()
  })
})
