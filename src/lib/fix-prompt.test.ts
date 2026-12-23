import { describe, expect, it } from 'vitest'
import { buildFixPrompt, MAX_PROMPT_FINDINGS, type PromptFinding } from './fix-prompt'

const context = { repoFullName: 'o/r', branch: 'main', commitSha: 'a'.repeat(40) }
const finding = (overrides: Partial<PromptFinding> = {}): PromptFinding => ({
  id: 'dead-exports',
  category: 'techDebt',
  severity: 'info',
  title: 'Unused export',
  detail: 'Never imported.',
  file: 'src/a.ts',
  line: 4,
  ...overrides,
})

describe('buildFixPrompt', () => {
  it('includes the repository, location, rule and problem', () => {
    const prompt = buildFixPrompt(context, [finding()])
    for (const text of ['o/r', 'aaaaaaaaaaaa', 'src/a.ts:4', 'dead-exports', 'Never imported.']) {
      expect(prompt).toContain(text)
    }
    expect(prompt).not.toContain('rotate')
  })

  it('puts critical issues first and says how many it left out', () => {
    const many = Array.from({ length: MAX_PROMPT_FINDINGS + 3 }, (_, i) => finding({ title: `Minor ${i}` }))
    const prompt = buildFixPrompt(context, [...many, finding({ severity: 'critical', title: 'Worst' })])
    expect(prompt).toContain('### 1. [critical] Worst')
    expect(prompt).toContain('4 lower-priority issues were left out')
  })

  it('tells the assistant to rotate and never print leaked credentials', () => {
    const prompt = buildFixPrompt(context, [finding({ ruleId: 'secret-aws-access-key', category: 'security' })])
    expect(prompt).toContain('never print the value')
    expect(prompt).toContain('rotate')
  })
})
