import { TRPCError } from '@trpc/server'
import type { CheckState, PullRequestCheck, PullRequestSummary } from '@/lib/pull-requests'
import { resolveGitHubToken } from './github'
import type { AccessibleProject } from './project-access'

const GITHUB_API = 'https://api.github.com'
const TIMEOUT_MS = 10_000
const WRITE_ROLES = new Set(['WRITE', 'MAINTAIN', 'ADMIN'])

export type MergeMethod = 'squash' | 'merge' | 'rebase'

export interface WorkflowRun {
  id: number
  name: string
  title: string
  branch: string
  state: CheckState
  url: string
  createdAt: string
}

export interface MaintainOverview {
  canWrite: boolean
  mergeMethods: MergeMethod[]
  openIssues: number
  openPullRequests: number
  pullRequests: PullRequestSummary[]
  runs: WorkflowRun[]
  /** Set when Actions could not be read; pull requests are still shown. */
  runsError: string | null
}

const OVERVIEW_QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    viewerPermission squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed
    issues(states: OPEN) { totalCount }
    pullRequests(states: OPEN, first: 30, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes {
        number title url isDraft updatedAt authorAssociation
        author { login }
        baseRefName headRefName headRefOid
        additions deletions changedFiles
        mergeable mergeStateStatus reviewDecision
        commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 50) { nodes {
          __typename
          ... on CheckRun { name status conclusion detailsUrl }
          ... on StatusContext { context state targetUrl }
        } } } } } }
      }
    }
  }
}`

interface RawContext {
  __typename: string
  name?: string
  status?: string
  conclusion?: string | null
  detailsUrl?: string | null
  context?: string
  state?: string
  targetUrl?: string | null
}

interface RawPullRequest {
  number: number
  title: string
  url: string
  isDraft: boolean
  updatedAt: string
  authorAssociation: string
  author: { login: string } | null
  baseRefName: string
  headRefName: string
  headRefOid: string
  additions: number
  deletions: number
  changedFiles: number
  mergeable: PullRequestSummary['mergeable']
  mergeStateStatus: string
  reviewDecision: PullRequestSummary['reviewDecision']
  commits: { nodes: { commit: { statusCheckRollup: { contexts: { nodes: RawContext[] } } | null } }[] }
}

interface RawRepository {
  viewerPermission: string | null
  squashMergeAllowed: boolean
  mergeCommitAllowed: boolean
  rebaseMergeAllowed: boolean
  issues: { totalCount: number }
  pullRequests: { totalCount: number; nodes: RawPullRequest[] }
}

interface RawRun {
  id: number
  name: string | null
  display_title: string
  head_branch: string | null
  status: string | null
  conclusion: string | null
  html_url: string
  created_at: string
}

/** Shared by check runs, commit statuses, and workflow runs; GraphQL values are upper case. */
export function toCheckState(status: string | null | undefined, conclusion: string | null | undefined): CheckState {
  if (status?.toLowerCase() !== 'completed') return 'running'
  switch (conclusion?.toLowerCase()) {
    case 'success':
      return 'passed'
    case 'neutral':
    case 'skipped':
    case 'stale':
      return 'skipped'
    default:
      return 'failed'
  }
}

function toCheck(raw: RawContext): PullRequestCheck {
  if (raw.__typename === 'CheckRun') {
    return { name: raw.name ?? 'check', state: toCheckState(raw.status, raw.conclusion), url: raw.detailsUrl ?? null }
  }
  const pending = raw.state === 'PENDING' || raw.state === 'EXPECTED'
  return {
    name: raw.context ?? 'status',
    state: pending ? 'running' : raw.state === 'SUCCESS' ? 'passed' : 'failed',
    url: raw.targetUrl ?? null,
  }
}

function repoPath(project: AccessibleProject): string {
  return project.repoFullName.split('/').map(encodeURIComponent).join('/')
}

async function requireToken(userId: string): Promise<string> {
  const { token } = await resolveGitHubToken(userId)
  if (!token) {
    throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Connect a GitHub account in Settings first.' })
  }
  return token
}

async function github<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${GITHUB_API}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Arbor-App',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    throw new TRPCError({ code: 'BAD_GATEWAY', message: 'GitHub did not respond. Check GitHub before trying again.' })
  }
  const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null
  if (response.ok) return body as T

  // GitHub's own message names the rule or permission that refused the request.
  const reason = body?.message ?? `HTTP ${response.status}`
  if (response.status === 401) {
    throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'GitHub rejected the saved token. Reconnect GitHub in Settings.' })
  }
  if (response.status === 403 || response.status === 404) {
    throw new TRPCError({ code: 'FORBIDDEN', message: `GitHub refused this: ${reason}` })
  }
  throw new TRPCError({ code: 'CONFLICT', message: `GitHub could not do this: ${reason}` })
}

export async function getMaintainOverview(userId: string, project: AccessibleProject): Promise<MaintainOverview> {
  const token = await requireToken(userId)
  const [owner, name] = project.repoFullName.split('/')
  const [graph, runs] = await Promise.all([
    github<{ data?: { repository: RawRepository | null }; errors?: { message: string }[] }>(token, '/graphql', {
      method: 'POST',
      body: { query: OVERVIEW_QUERY, variables: { owner, name } },
    }),
    github<{ workflow_runs: RawRun[] }>(token, `/repos/${repoPath(project)}/actions/runs?per_page=10`).catch(
      (error: unknown) => (error instanceof Error ? error.message : 'Workflow runs are unavailable.')
    ),
  ])
  // GraphQL reports failures with HTTP 200.
  const repository = graph.data?.repository
  if (!repository) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: graph.errors?.[0]?.message ?? 'GitHub did not return this repository.',
    })
  }

  return {
    canWrite: WRITE_ROLES.has(repository.viewerPermission ?? ''),
    mergeMethods: [
      ...(repository.squashMergeAllowed ? (['squash'] as const) : []),
      ...(repository.mergeCommitAllowed ? (['merge'] as const) : []),
      ...(repository.rebaseMergeAllowed ? (['rebase'] as const) : []),
    ],
    openIssues: repository.issues.totalCount,
    openPullRequests: repository.pullRequests.totalCount,
    pullRequests: repository.pullRequests.nodes.map((pr) => ({
      number: pr.number,
      title: pr.title,
      url: pr.url,
      author: pr.author?.login ?? 'ghost',
      firstTimeContributor: ['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER'].includes(pr.authorAssociation),
      isDraft: pr.isDraft,
      updatedAt: pr.updatedAt,
      baseBranch: pr.baseRefName,
      headBranch: pr.headRefName,
      headSha: pr.headRefOid,
      additions: pr.additions,
      deletions: pr.deletions,
      changedFiles: pr.changedFiles,
      mergeable: pr.mergeable,
      mergeState: pr.mergeStateStatus,
      reviewDecision: pr.reviewDecision,
      checks: (pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? []).map(toCheck),
    })),
    runs:
      typeof runs === 'string'
        ? []
        : runs.workflow_runs.map((run) => ({
            id: run.id,
            name: run.name ?? 'Workflow',
            title: run.display_title,
            branch: run.head_branch ?? '',
            state: toCheckState(run.status, run.conclusion),
            url: run.html_url,
            createdAt: run.created_at,
          })),
    runsError: typeof runs === 'string' ? runs : null,
  }
}

/** `headSha` is the commit the user reviewed; GitHub refuses the merge if it moved. */
export async function mergePullRequest(
  userId: string,
  project: AccessibleProject,
  input: { number: number; headSha: string; method: MergeMethod }
): Promise<{ sha: string }> {
  const token = await requireToken(userId)
  return github(token, `/repos/${repoPath(project)}/pulls/${input.number}/merge`, {
    method: 'PUT',
    body: { sha: input.headSha, merge_method: input.method },
  })
}

export async function updatePullRequestBranch(
  userId: string,
  project: AccessibleProject,
  input: { number: number; headSha: string }
): Promise<void> {
  const token = await requireToken(userId)
  await github(token, `/repos/${repoPath(project)}/pulls/${input.number}/update-branch`, {
    method: 'PUT',
    body: { expected_head_sha: input.headSha },
  })
}

export async function rerunFailedJobs(userId: string, project: AccessibleProject, runId: number): Promise<void> {
  const token = await requireToken(userId)
  await github(token, `/repos/${repoPath(project)}/actions/runs/${runId}/rerun-failed-jobs`, { method: 'POST' })
}

export async function createIssue(
  userId: string,
  project: AccessibleProject,
  input: { title: string; body: string }
): Promise<{ url: string; number: number }> {
  const token = await requireToken(userId)
  const issue = await github<{ html_url: string; number: number }>(token, `/repos/${repoPath(project)}/issues`, {
    method: 'POST',
    body: input,
  })
  return { url: issue.html_url, number: issue.number }
}

/** Live visibility; the stored flag can be stale when a repository was made public later. */
export async function isRepositoryPrivate(userId: string, project: AccessibleProject): Promise<boolean> {
  const token = await requireToken(userId)
  return (await github<{ private: boolean }>(token, `/repos/${repoPath(project)}`)).private
}
