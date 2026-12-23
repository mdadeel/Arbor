import { describe, expect, it } from 'vitest'
import {
  evaluatePullRequestCheck,
  isScanCadence,
  nextScanRun,
  PR_CHECK_CONTEXT,
  pullRequestCheckDescription,
} from './workflow'

describe('scan cadence helpers', () => {
  it('recognizes supported cadences', () => {
    expect(isScanCadence('daily')).toBe(true)
    expect(isScanCadence('weekly')).toBe(true)
    expect(isScanCadence('hourly')).toBe(false)
    expect(isScanCadence(null)).toBe(false)
  })

  it('computes the next run from now', () => {
    const now = new Date('2026-12-20T10:00:00.000Z')
    expect(nextScanRun(now, 'daily').toISOString()).toBe('2026-12-21T10:00:00.000Z')
    expect(nextScanRun(now, 'weekly').toISOString()).toBe('2026-12-27T10:00:00.000Z')
  })
})

describe('evaluatePullRequestCheck', () => {
  it('fails when any critical finding is present', () => {
    const result = evaluatePullRequestCheck({
      overallScore: 82,
      findings: [
        { severity: 'critical' },
        { severity: 'warning' },
        { severity: 'warning' },
      ],
    })
    expect(result).toEqual({
      state: 'failure',
      description: 'Score 82/100 · 1 critical · 2 warnings',
    })
  })

  it('passes when there are no critical findings', () => {
    expect(evaluatePullRequestCheck({ overallScore: 74, findings: [{ severity: 'info' }] })).toEqual({
      state: 'success',
      description: 'Score 74/100 · 0 critical · 0 warnings',
    })
  })

  it('handles missing scores and truncates long descriptions', () => {
    const result = evaluatePullRequestCheck({ overallScore: null, findings: [] })
    expect(result.description).toBe('Score n/a · 0 critical · 0 warnings')
    expect(pullRequestCheckDescription('x'.repeat(200))).toHaveLength(140)
    expect(PR_CHECK_CONTEXT).toBe('arbor/code-health')
  })
})
