import { describe, expect, it } from 'vitest'
import { buildHotspots, hotspotFinding, parseGitLogNumstat } from './hotspots'
import type { FileComplexityEntry } from '@/server/analysis/types'

const gitLog = [
  '@@@aaaa',
  '',
  '10\t2\tsrc/a.ts',
  '1\t0\tsrc/b.ts',
  '-\t-\tassets/logo.png',
  '@@@bbbb',
  '',
  '3\t1\tsrc/a.ts',
  '5\t5\tsrc/a.ts',
  '@@@cccc',
  '',
  'malformed line without tabs',
  '2\t0\tsrc/c.ts',
].join('\n')

function complexity(file: string, cyclomaticComplexity: number, loc = 100): FileComplexityEntry {
  return { file, loc, cyclomaticComplexity, functionCount: 3 }
}

describe('parseGitLogNumstat', () => {
  it('counts each file once per commit and sums changed lines', () => {
    expect(parseGitLogNumstat(gitLog)).toEqual([
      { file: 'assets/logo.png', commits: 1, linesChanged: 0 },
      { file: 'src/a.ts', commits: 2, linesChanged: 26 },
      { file: 'src/b.ts', commits: 1, linesChanged: 1 },
      { file: 'src/c.ts', commits: 1, linesChanged: 2 },
    ])
  })

  it('returns an empty list for empty or malformed output', () => {
    expect(parseGitLogNumstat('')).toEqual([])
    expect(parseGitLogNumstat('@@@sha\n\nnot numstat')).toEqual([])
  })
})

describe('buildHotspots', () => {
  const complexities = [
    complexity('src/a.ts', 20, 300),
    complexity('src/b.ts', 12, 120),
    complexity('src/c.ts', 5, 40),
    complexity('src/unmatched.ts', 40, 500),
  ]

  it('joins git churn with parsed complexity and ranks by churn × complexity', () => {
    const hotspots = buildHotspots({
      churn: [
        { file: 'src/a.ts', commits: 6, linesChanged: 120 },
        { file: 'src/b.ts', commits: 4, linesChanged: 50 },
        { file: 'src/c.ts', commits: 2, linesChanged: 9 },
        { file: 'src/unmatched.ts', commits: 0, linesChanged: 0 },
      ],
      complexities,
    })

    expect(hotspots.map((hotspot) => hotspot.file)).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts'])
    expect(hotspots[0]).toEqual({
      file: 'src/a.ts',
      churn: 6,
      linesChanged: 120,
      cyclomaticComplexity: 20,
      loc: 300,
      score: 120,
      tier: 'high',
    })
    expect(hotspots[1].tier).toBe('medium')
    expect(hotspots[2].tier).toBe('low')
  })

  it('drops files with no churn or zero complexity and applies the limit', () => {
    const limited = buildHotspots({
      churn: [
        { file: 'src/a.ts', commits: 6, linesChanged: 120 },
        { file: 'src/b.ts', commits: 4, linesChanged: 50 },
      ],
      complexities: [...complexities, complexity('src/zero.ts', 0, 10)],
      limit: 1,
    })
    expect(limited.map((hotspot) => hotspot.file)).toEqual(['src/a.ts'])

    const empty = buildHotspots({
      churn: [{ file: 'src/zero.ts', commits: 4, linesChanged: 20 }],
      complexities: [complexity('src/zero.ts', 0, 10)],
    })
    expect(empty).toEqual([])
  })

  it('breaks score ties deterministically', () => {
    const hotspots = buildHotspots({
      churn: [
        { file: 'src/z.ts', commits: 2, linesChanged: 10 },
        { file: 'src/a.ts', commits: 2, linesChanged: 10 },
      ],
      complexities: [complexity('src/z.ts', 5), complexity('src/a.ts', 5)],
    })
    expect(hotspots.map((hotspot) => hotspot.file)).toEqual(['src/a.ts', 'src/z.ts'])
  })
})

describe('hotspotFinding', () => {
  const hotspot = {
    file: 'src/a.ts',
    churn: 6,
    linesChanged: 120,
    cyclomaticComplexity: 20,
    loc: 300,
    score: 120,
    tier: 'high' as const,
  }

  it('returns null when there are no hotspots', () => {
    expect(hotspotFinding([])).toBeNull()
  })

  it('creates one techDebt finding for the top hotspot with warning severity for high tier', () => {
    const finding = hotspotFinding([hotspot])
    expect(finding).toMatchObject({
      id: 'hotspot-churn-complexity',
      ruleId: 'hotspot-churn-complexity',
      category: 'techDebt',
      severity: 'warning',
      file: 'src/a.ts',
      count: 1,
      confidence: 'medium',
    })
    expect(finding?.detail).toContain('src/a.ts — 6 commit(s) × complexity 20 = 120')
    expect(finding?.recommendation).toContain('src/a.ts')
    expect(finding?.evidence?.[0]).toContain('6 commits')
  })

  it('uses info severity when the top hotspot is not high tier', () => {
    const finding = hotspotFinding([{ ...hotspot, tier: 'medium' }])
    expect(finding?.severity).toBe('info')
  })
})
