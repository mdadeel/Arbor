import { PR_CHECK_CONTEXT, pullRequestCheckDescription } from '@/lib/workflow'

const GITHUB_API = 'https://api.github.com'
const STATUS_TIMEOUT_MS = 5_000
const VALID_STATES = ['error', 'failure', 'pending', 'success'] as const

export type CommitStatusState = (typeof VALID_STATES)[number]

export interface CommitStatusInput {
  token: string
  repoFullName: string
  sha: string
  state: CommitStatusState
  description: string
  targetUrl?: string
}

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const SHA_PATTERN = /^[0-9a-f]{7,40}$/i

/**
 * Posts a commit status to GitHub. Best-effort by design: callers use the
 * boolean result and failures never propagate or log the token.
 */
export async function postCommitStatus(input: CommitStatusInput): Promise<boolean> {
  if (!input.token) return false
  if (!REPO_PATTERN.test(input.repoFullName)) return false
  if (!SHA_PATTERN.test(input.sha)) return false
  if (!VALID_STATES.includes(input.state)) return false

  const repoPath = input.repoFullName.split('/').map(encodeURIComponent).join('/')
  const body: Record<string, string> = {
    state: input.state,
    context: PR_CHECK_CONTEXT,
    description: pullRequestCheckDescription(input.description),
  }
  const targetUrl = input.targetUrl?.trim()
  if (targetUrl) body.target_url = targetUrl

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS)
  try {
    const response = await fetch(`${GITHUB_API}/repos/${repoPath}/statuses/${encodeURIComponent(input.sha)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Arbor-App',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    })
    await response.body?.cancel().catch(() => {})
    return response.ok
  } catch {
    return false
  } finally {
    clearTimeout(timeoutId)
  }
}
