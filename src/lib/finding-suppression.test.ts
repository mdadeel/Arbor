import { describe, expect, it } from 'vitest'
import {
  filterStoredFindings,
  filterSuppressedFindings,
  isFindingSuppressed,
} from './finding-suppression'

const finding = {
  id: 'secret-github-token-src/a.ts-12',
  ruleId: 'secret-github-token',
  category: 'security',
  title: 'token',
  file: 'src/a.ts',
}

describe('finding suppression matching', () => {
  it('hides a rule across all files when the suppression has no file', () => {
    expect(isFindingSuppressed(finding, [{ ruleId: 'secret-github-token', file: '' }])).toBe(true)
  })

  it('hides only the named file for file-scoped suppressions', () => {
    expect(isFindingSuppressed(finding, [{ ruleId: 'secret-github-token', file: 'src/a.ts' }])).toBe(true)
    expect(isFindingSuppressed(finding, [{ ruleId: 'secret-github-token', file: 'src/b.ts' }])).toBe(false)
  })

  it('does not hide findings without a file when the suppression is file-scoped', () => {
    expect(
      isFindingSuppressed({ ...finding, file: undefined }, [{ ruleId: 'secret-github-token', file: 'src/a.ts' }])
    ).toBe(false)
  })

  it('falls back to the finding id when no ruleId is stored', () => {
    const findingWithoutRule = { id: 'dead-exports', category: 'techDebt', title: 'x' }
    expect(isFindingSuppressed(findingWithoutRule, [{ ruleId: 'dead-exports', file: '' }])).toBe(true)
  })

  it('filters lists and treats non-array stored JSON as empty', () => {
    const other = { ...finding, id: 'secret-github-token-src/b.ts-3', file: 'src/b.ts' }
    expect(
      filterSuppressedFindings([finding, other], [{ ruleId: 'secret-github-token', file: 'src/a.ts' }])
    ).toEqual([other])
    expect(filterStoredFindings(null, [])).toEqual([])
    expect(filterStoredFindings({ nope: true }, [])).toEqual([])
    expect(filterStoredFindings([finding], [{ ruleId: 'secret-github-token', file: '' }])).toEqual([])
  })
})
