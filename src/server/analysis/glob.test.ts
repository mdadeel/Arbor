import { describe, expect, it } from 'vitest'
import { createIgnoreMatcher, parseIgnoreRules } from './glob'

describe('parseIgnoreRules', () => {
  it('skips comments, blank lines, and negations when negations are disabled', () => {
    const rules = parseIgnoreRules(['# comment', '', 'fixtures/**', '!keep.ts'], { allowNegations: false })
    expect(rules).toHaveLength(1)
    expect(rules[0].negated).toBe(false)
  })

  it('tracks negation, directory-only and anchored patterns', () => {
    const rules = parseIgnoreRules(['*.log', '!keep.log', 'case-study/', '/docs/*', 'config/local.json'])
    expect(rules.map((r) => r.negated)).toEqual([false, true, false, false, false])
    expect(rules[2].directoryOnly).toBe(true)
  })
})

describe('createIgnoreMatcher', () => {
  const matcher = createIgnoreMatcher(
    parseIgnoreRules([
      '*.log',
      '!keep.log',
      'case-study/',
      '/docs/*',
      'config/local.json',
      '**/*.tmp',
      'a/**/b.ts',
    ])
  )

  it('matches unanchored globs at any depth and honors negation order', () => {
    expect(matcher('debug.log')).toBe(true)
    expect(matcher('nested/debug.log')).toBe(true)
    expect(matcher('keep.log')).toBe(false)
    expect(matcher('nested/keep.log')).toBe(false)
  })

  it('matches directory-only patterns only for directories', () => {
    expect(matcher('case-study', true)).toBe(true)
    expect(matcher('nested/case-study', true)).toBe(true)
    expect(matcher('case-study', false)).toBe(false)
  })

  it('matches anchored patterns only at the repository root', () => {
    expect(matcher('docs/guide.md')).toBe(true)
    expect(matcher('sub/docs/guide.md')).toBe(false)
    expect(matcher('config/local.json')).toBe(true)
    expect(matcher('sub/config/local.json')).toBe(false)
  })

  it('supports globstar and character classes', () => {
    expect(matcher('x/y.tmp')).toBe(true)
    expect(matcher('a/b.ts')).toBe(true)
    expect(matcher('a/x/y/b.ts')).toBe(true)
    const classes = createIgnoreMatcher(parseIgnoreRules(['file[0-9].ts']))
    expect(classes('file3.ts')).toBe(true)
    expect(classes('fileX.ts')).toBe(false)
  })
})
