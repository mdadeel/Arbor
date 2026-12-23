import { expect, it } from 'vitest'
import { groupByTitle } from './finding-groups'

it('groups findings by title and keeps the order they came in', () => {
  const findings = [
    { title: 'Button name', file: 'a' },
    { title: 'Token', file: 'b' },
    { title: 'Button name', file: 'c' },
  ]
  expect(groupByTitle(findings)).toEqual([[findings[0], findings[2]], [findings[1]]])
  expect(groupByTitle([])).toEqual([])
})
