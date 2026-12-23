import { describe, expect, it } from 'vitest'
import { buildPullRequestPrompt, canMerge, pullRequestBlockers, type PullRequestSummary } from './pull-requests'

const pr = (overrides: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
  number: 7, title: 'Add x', url: 'https://github.com/o/r/pull/7', author: 'dev', firstTimeContributor: false,
  isDraft: false, updatedAt: '2026-12-20T00:00:00Z', baseBranch: 'main', headBranch: 'x', headSha: 'a'.repeat(40),
  additions: 1, deletions: 1, changedFiles: 1, mergeable: 'MERGEABLE', mergeState: 'CLEAN', reviewDecision: null,
  checks: [], ...overrides,
})

describe('pull request blockers', () => {
  it('reports nothing for a clean pull request', () => {
    expect(pullRequestBlockers(pr())).toEqual([])
    expect(canMerge(pr())).toBe(true)
  })

  it('names conflicts, failing checks and missing reviews', () => {
    const blocked = pr({
      mergeable: 'CONFLICTING', mergeState: 'DIRTY', reviewDecision: 'REVIEW_REQUIRED',
      checks: [{ name: 'build', state: 'failed', url: null }, { name: 'lint', state: 'passed', url: null }],
    })
    const titles = pullRequestBlockers(blocked).map((blocker) => blocker.title)
    expect(titles).toEqual(['Conflicts with main', '1 failing check: build', 'Needs an approving review'])
    expect(canMerge(blocked)).toBe(false)
    expect(buildPullRequestPrompt('o/r', blocked)).toContain('1 failing check: build')
  })

  it('explains a block that GitHub gives no reason for', () => {
    expect(pullRequestBlockers(pr({ mergeState: 'BLOCKED' }))[0].title).toBe('Blocked by a branch rule')
  })

  it.each([{ isDraft: true }, { mergeState: 'BEHIND' }, { mergeState: 'BLOCKED' }, { mergeable: 'UNKNOWN' as const }])(
    'does not offer a merge for %o',
    (overrides) => expect(canMerge(pr(overrides))).toBe(false)
  )
})
