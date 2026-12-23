import { describe, expect, it } from 'vitest'
import { failedStepLabel, getScanProgress, SCAN_STEPS } from './scan-progress'

describe('getScanProgress', () => {
  it('counts finished steps and never reaches 100% while running', () => {
    const percents = SCAN_STEPS.map(({ key }) => getScanProgress('analyzing', { progress: { step: key } }).percent)
    expect(percents).toEqual([...percents].sort((a, b) => a - b))
    expect(percents[0]).toBe(0)
    expect(percents.at(-1)).toBeLessThan(100)
    expect(getScanProgress('completed', null).percent).toBe(100)
  })

  it('falls back to the status when no step was recorded or it is unknown', () => {
    expect(getScanProgress('queued', null).index).toBe(-1)
    expect(getScanProgress('analyzing', { progress: { step: 'nope' } }).index).toBe(2)
    expect(getScanProgress('cloning', 'garbage').index).toBe(0)
  })
})

it('names the step a failed scan stopped on', () => {
  expect(failedStepLabel({ progress: { step: 'clone' } })).toBe('Clone repository')
  expect(failedStepLabel({ files: 3 })).toBeNull()
})
