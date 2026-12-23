import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { RULE_CATALOG } from './rule-catalog'

const SOURCES = [
  'src/server/analysis/checks.ts',
  'src/server/analysis/designSystem.ts',
  'src/server/analysis/index.ts',
  'src/lib/dependency-audit.ts',
  'src/lib/hotspots.ts',
]

const catalogued = RULE_CATALOG.flatMap((group) => group.rules.map((rule) => rule.id))

function isCatalogued(ruleId: string): boolean {
  return catalogued.some((id) => (id.endsWith('*') ? ruleId.startsWith(id.slice(0, -1)) : id === ruleId))
}

describe('RULE_CATALOG', () => {
  it('lists every rule the engine can report', () => {
    const emitted = SOURCES.flatMap((file) => {
      const source = fs.readFileSync(path.resolve(file), 'utf8')
      // `id: 'x'` / `ruleId: 'x'` / `X_RULE_ID = 'x'`; template ids are cut at the first `${`.
      return [...source.matchAll(/(?:\b(?:id|ruleId): |RULE_ID = )(?:'([\w-]+)'|`([\w-]+?)-?\$\{)/g)].map(
        (match) => match[1] ?? `${match[2]}-`
      )
    })
    expect(emitted.length).toBeGreaterThan(25)
    // The `-more` row reports overflow under the `dependency-advisory` rule.
    const missing = emitted.map((id) => id.replace(/-more$/, '')).filter((id) => !isCatalogued(id) && !isCatalogued(id.replace(/-$/, '')))
    expect(missing).toEqual([])
  })

  it('has no duplicate rules', () => {
    expect(new Set(catalogued).size).toBe(catalogued.length)
  })
})
