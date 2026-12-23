export type CheckState = 'passed' | 'failed' | 'running' | 'skipped'

export interface PullRequestCheck {
  name: string
  state: CheckState
  url: string | null
}

export interface PullRequestSummary {
  number: number
  title: string
  url: string
  author: string
  firstTimeContributor: boolean
  isDraft: boolean
  updatedAt: string
  baseBranch: string
  headBranch: string
  headSha: string
  additions: number
  deletions: number
  changedFiles: number
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
  mergeState: string
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  checks: PullRequestCheck[]
}

export interface Blocker {
  title: string
  /** What the contributor or maintainer does next. */
  fix: string
}

/** Everything between a pull request and a merge, in the order to resolve it. */
export function pullRequestBlockers(pr: PullRequestSummary): Blocker[] {
  const blockers: Blocker[] = []
  const failed = pr.checks.filter((check) => check.state === 'failed')
  const running = pr.checks.filter((check) => check.state === 'running')

  if (pr.isDraft) {
    blockers.push({ title: 'Still a draft', fix: 'The author marks it ready for review on GitHub.' })
  }
  if (pr.mergeable === 'CONFLICTING') {
    blockers.push({
      title: `Conflicts with ${pr.baseBranch}`,
      fix: `Merge ${pr.baseBranch} into ${pr.headBranch}, resolve the conflicting files, and push.`,
    })
  }
  if (failed.length > 0) {
    blockers.push({
      title: `${failed.length} failing ${failed.length === 1 ? 'check' : 'checks'}: ${failed.map((check) => check.name).join(', ')}`,
      fix: 'Open the failing check for its log. Re-run it if it is flaky; otherwise push a fix.',
    })
  }
  if (running.length > 0) {
    blockers.push({
      title: `${running.length} ${running.length === 1 ? 'check' : 'checks'} still running`,
      fix: 'Wait for the checks to finish.',
    })
  }
  if (pr.reviewDecision === 'CHANGES_REQUESTED') {
    blockers.push({ title: 'A reviewer requested changes', fix: 'Address the comments, push, and ask for another review.' })
  }
  if (pr.reviewDecision === 'REVIEW_REQUIRED') {
    blockers.push({ title: 'Needs an approving review', fix: 'Someone with write access reviews and approves it.' })
  }
  if (pr.mergeState === 'BEHIND') {
    blockers.push({ title: `Behind ${pr.baseBranch}`, fix: 'Update the branch, then let the checks run again.' })
  }
  if (blockers.length === 0 && pr.mergeState === 'BLOCKED') {
    blockers.push({
      title: 'Blocked by a branch rule',
      fix: 'A required check, review, or signature is missing. If this is a first contribution, its workflows may need approval on GitHub.',
    })
  }
  return blockers
}

/** GitHub refuses these states whatever the user's role; other blockers are advisory. */
export function canMerge(pr: PullRequestSummary): boolean {
  return !pr.isDraft && pr.mergeable === 'MERGEABLE' && !['BLOCKED', 'BEHIND', 'DIRTY'].includes(pr.mergeState)
}

/** A prompt for the contributor's AI tool that covers every blocker code can fix. */
export function buildPullRequestPrompt(repoFullName: string, pr: PullRequestSummary): string {
  return [
    `You are a senior engineer working in ${repoFullName} on pull request #${pr.number} ("${pr.title}"), branch ${pr.headBranch} into ${pr.baseBranch}.`,
    'Get this pull request ready to merge. What is blocking it:',
    '',
    ...pullRequestBlockers(pr).map((blocker, index) => `${index + 1}. ${blocker.title}. ${blocker.fix}`),
    '',
    'Rules: reproduce each failing check locally before changing code, fix the root cause, keep the change limited to this pull request, and never skip or delete a test to make a check pass.',
    'When resolving conflicts, keep the intent of both sides and tell me about any conflict where they disagree.',
    'Finish by listing what you changed and the checks you ran.',
  ].join('\n')
}
