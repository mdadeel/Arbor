import { describe, expect, it } from 'vitest'
import { renderScoreBadgeSvg } from './badge'

describe('renderScoreBadgeSvg', () => {
  it('renders an accessible 128x20 score badge with threshold colors', () => {
    const green = renderScoreBadgeSvg(88)
    expect(green).toContain('width="128" height="20"')
    expect(green).toContain('role="img"')
    expect(green).toContain('aria-label="Arbor score: 88/100"')
    expect(green).toContain('<title>Arbor score: 88/100</title>')
    expect(green).toContain('>Arbor</text>')
    expect(green).toContain('>88/100</text>')
    expect(green).toContain('#2da44e')

    expect(renderScoreBadgeSvg(70)).toContain('#bf8700')
    expect(renderScoreBadgeSvg(35)).toContain('#cf222e')
  })

  it('renders a neutral n/a badge for missing or invalid scores', () => {
    for (const score of [null, Number.NaN, Number.POSITIVE_INFINITY]) {
      const svg = renderScoreBadgeSvg(score)
      expect(svg).toContain('>n/a</text>')
      expect(svg).toContain('aria-label="Arbor score: not available"')
      expect(svg).toContain('#6e7781')
    }
  })

  it('rounds and clamps scores into the 0-100 range', () => {
    expect(renderScoreBadgeSvg(87.6)).toContain('>88/100</text>')
    expect(renderScoreBadgeSvg(150)).toContain('>100/100</text>')
    expect(renderScoreBadgeSvg(-5)).toContain('>0/100</text>')
  })
})
