import { findingRuleId } from '@/lib/finding-meta'

/** Keeps a prompt small enough for one reviewable change in any AI tool. */
export const MAX_PROMPT_FINDINGS = 25

export interface PromptFinding {
  id: string
  ruleId?: string
  category: string
  severity: string
  title: string
  detail: string
  impact?: string
  recommendation?: string
  confidence?: string
  evidence?: string[]
  paths?: string[]
  file?: string
  line?: number
}

export interface PromptContext {
  repoFullName: string
  branch: string
  commitSha?: string | null
}

const SEVERITY_ORDER: Record<string, number> = { critical: 0, warning: 1, info: 2 }

function describeFinding(finding: PromptFinding, number: number): string {
  const location = finding.file
    ? `${finding.file}${finding.line ? `:${finding.line}` : ''}`
    : 'repository-wide'
  const evidence = [...(finding.evidence ?? []), ...(finding.paths ?? [])]
    .filter((item) => item !== location)
    .slice(0, 8)
  return [
    `### ${number}. [${finding.severity}] ${finding.title}`,
    `- Location: ${location}`,
    `- Rule: ${findingRuleId(finding)} (${finding.category}${finding.confidence ? `, ${finding.confidence} confidence` : ''})`,
    `- Problem: ${finding.detail}`,
    finding.impact ? `- Impact: ${finding.impact}` : null,
    finding.recommendation ? `- Suggested fix: ${finding.recommendation}` : null,
    evidence.length > 0 ? `- Evidence:\n${evidence.map((item) => `  - ${item}`).join('\n')}` : null,
  ]
    .filter(Boolean)
    .join('\n')
}

/** A self-contained prompt to paste into any AI coding tool opened on the repository. */
export function buildFixPrompt(context: PromptContext, findings: readonly PromptFinding[]): string {
  const ordered = [...findings].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3)
  )
  const included = ordered.slice(0, MAX_PROMPT_FINDINGS)
  const omitted = ordered.length - included.length
  const hasSecret = included.some((finding) => findingRuleId(finding).startsWith('secret-'))
  const revision = context.commitSha ? ` at commit ${context.commitSha.slice(0, 12)}` : ''

  return [
    `You are a senior engineer working in the repository ${context.repoFullName} (branch ${context.branch}${revision}).`,
    `Fix the ${included.length === 1 ? 'issue' : `${included.length} issues`} below, found by Arbor static analysis.`,
    '',
    '## Rules',
    '1. Open each location and confirm the issue is real before editing. If it is a false positive, leave the code alone and say why.',
    '2. Fix the root cause with the smallest change that follows the existing conventions. Do not refactor unrelated code.',
    '3. Do not silence the check, delete tests, or weaken types to make an issue disappear.',
    '4. Add or update a test when behavior changes, then run the project type check, linter, tests, and build.',
    ...(hasSecret
      ? [
          '5. For exposed credentials: never print the value. Move it to an environment variable, and tell me to revoke and rotate it, because it remains in git history.',
        ]
      : []),
    '',
    '## Issues',
    included.map((finding, index) => describeFinding(finding, index + 1)).join('\n\n'),
    ...(omitted > 0
      ? ['', `${omitted} lower-priority ${omitted === 1 ? 'issue was' : 'issues were'} left out to keep this change reviewable.`]
      : []),
    '',
    '## When done',
    'For each issue, report: fixed, false positive, or needs my decision, with the files changed and the checks you ran.',
  ].join('\n')
}
