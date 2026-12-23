import { describe, expect, it } from 'vitest'
import { reportVerdict } from './report-verdict'

describe('reportVerdict', () => {
  it('leads with critical findings whatever the score is', () => {
    const verdict = reportVerdict({ overall: 95, security: 98, designSystem: 22 }, 1, 3)
    expect(verdict.title).toBe('1 critical finding to fix first')
    expect(verdict.detail).toBe('The grade cannot rise above C until it is closed. The weakest area is design system at 22.')
  })

  it('does not name a weakest area when every area is healthy', () => {
    expect(reportVerdict({ overall: 92, security: 90 }, 0, 0)).toEqual({ title: 'In good shape', detail: 'No critical findings.' })
  })

  it('separates middling, poor and unscored reports', () => {
    expect(reportVerdict({ overall: 70 }, 0, 2).title).toBe('Some areas need work')
    expect(reportVerdict({ overall: 40 }, 0, 2).title).toBe('Needs attention')
    expect(reportVerdict({ overall: null }, 0, 0).title).toBe('Not enough code to score')
  })
})
