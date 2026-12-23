import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import { resolveGitHubToken } from './github'
import { isAppToken, listInstalledRepositories } from './github-app'
import { postCommitStatus, type CommitStatusState } from './github-status'

const GITHUB_API = 'https://api.github.com'
const HOOK_TIMEOUT_MS = 8_000
/** Per project, so one busy repository cannot starve the others. */
const HOURLY_PR_CHECK_LIMIT = 30
const SHA_PATTERN = /^[0-9a-f]{40}$/i

export interface PullRequestWebhookPayload {
  action?: string
  number?: number
  pull_request?: {
    title?: string
    head?: { sha?: string; ref?: string }
    base?: { ref?: string }
  }
  repository?: { full_name?: string }
}

export interface QueuePullRequestResult {
  queued: number
  skipped: number
}

function appUrl(): string {
  return env.APP_URL.replace(/\/+$/, '')
}

function reportUrl(slug?: string | null, analysisId?: string | null): string | undefined {
  if (!slug || !analysisId) return undefined
  return `${appUrl()}/projects/${encodeURIComponent(slug)}?analysisId=${encodeURIComponent(analysisId)}`
}

function githubHeaders(token: string, json = false): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Arbor-App',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

/** Queues one analysis per active project matching a GitHub PR webhook. */
export async function queuePullRequestChecks(payload: PullRequestWebhookPayload): Promise<QueuePullRequestResult> {
  const number = payload.number
  const repoFullName = payload.repository?.full_name?.trim()
  const sha = payload.pull_request?.head?.sha?.trim()
  const branch = payload.pull_request?.head?.ref?.trim()
  if (!Number.isInteger(number) || (number as number) <= 0 || !repoFullName || !sha || !SHA_PATTERN.test(sha) || !branch) {
    throw new Error('Invalid pull_request webhook payload.')
  }

  const projects = await prisma.project.findMany({
    where: { repoFullName: { equals: repoFullName, mode: 'insensitive' }, status: 'active', prChecksEnabled: true },
    select: { id: true, slug: true, userId: true, defaultBranch: true, repoFullName: true },
  })

  let queued = 0
  let skipped = 0
  for (const project of projects) {
    const existing = await prisma.analysis.findFirst({
      where: {
        projectId: project.id,
        pullRequestNumber: number,
        requestedCommitSha: sha,
        status: { not: 'failed' },
      },
      select: { id: true },
    })
    if (existing) {
      skipped++
      continue
    }

    // Anyone can open a pull request on a public repository, so cap the compute it can use.
    const recent = await prisma.analysis.count({
      where: {
        projectId: project.id,
        pullRequestNumber: { not: null },
        createdAt: { gte: new Date(Date.now() - 60 * 60_000) },
      },
    })
    if (recent >= HOURLY_PR_CHECK_LIMIT) {
      skipped++
      continue
    }

    // A newer push replaces checks for older commits that have not started yet.
    await prisma.analysis.deleteMany({
      where: { projectId: project.id, pullRequestNumber: number, status: 'queued' },
    })

    const analysis = await prisma.analysis.create({
      data: {
        projectId: project.id,
        branch,
        status: 'queued',
        pullRequestNumber: number,
        requestedCommitSha: sha,
      },
    })
    queued++

    // Pending commit status is informational; a GitHub failure must not lose the queued analysis.
    try {
      const { token } = await resolveGitHubToken(project.userId)
      if (token) {
        await postCommitStatus({
          token,
          repoFullName: project.repoFullName,
          sha,
          state: 'pending',
          description: `Pull request #${number} analysis queued`,
          targetUrl: reportUrl(project.slug, analysis.id),
        })
      }
    } catch {
      // best effort
    }
  }
  return { queued, skipped }
}

export interface PublishPullRequestStatusInput {
  userId: string
  repoFullName: string
  sha: string
  state: CommitStatusState
  description: string
  slug?: string | null
  analysisId?: string | null
}

/** Best-effort final/pending commit status publication for a PR analysis. */
export async function publishPullRequestStatus(input: PublishPullRequestStatusInput): Promise<boolean> {
  try {
    const { token } = await resolveGitHubToken(input.userId)
    if (!token) return false
    return await postCommitStatus({
      token,
      repoFullName: input.repoFullName,
      sha: input.sha,
      state: input.state,
      description: input.description,
      targetUrl: reportUrl(input.slug, input.analysisId),
    })
  } catch {
    return false
  }
}

function webhookError(message: string): TRPCError {
  return new TRPCError({ code: 'PRECONDITION_FAILED', message })
}

interface GitHubHook {
  id?: number
  config?: { url?: string }
}

/**
 * Creates or updates the repository webhook that feeds PR checks when the server
 * uses an OAuth App or personal token. Requires admin access to the repository.
 */
async function ensureRepositoryWebhook(token: string, repoFullName: string): Promise<void> {
  const url = `${appUrl()}/api/github/webhook`
  const repoPath = repoFullName.split('/').map(encodeURIComponent).join('/')
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), HOOK_TIMEOUT_MS)
  const config = { url, content_type: 'json', secret: env.GITHUB_WEBHOOK_SECRET, insecure_ssl: '0' }
  try {
    const listRes = await fetch(`${GITHUB_API}/repos/${repoPath}/hooks?per_page=100`, {
      headers: githubHeaders(token),
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!listRes.ok) {
      await listRes.body?.cancel().catch(() => {})
      if (listRes.status === 403 || listRes.status === 404) {
        throw webhookError('GitHub denied webhook management (admin access is required for this repository).')
      }
      throw webhookError(`GitHub returned HTTP ${listRes.status} while listing webhooks.`)
    }
    const hooks = (await listRes.json()) as GitHubHook[]
    const existing = Array.isArray(hooks) ? hooks.find((hook) => hook.config?.url === url) : undefined

    if (existing?.id !== undefined) {
      const updateRes = await fetch(`${GITHUB_API}/repos/${repoPath}/hooks/${existing.id}`, {
        method: 'PATCH',
        headers: githubHeaders(token, true),
        body: JSON.stringify({ active: true, events: ['pull_request'], config }),
        signal: controller.signal,
        cache: 'no-store',
      })
      if (!updateRes.ok) {
        await updateRes.body?.cancel().catch(() => {})
        throw webhookError(`GitHub returned HTTP ${updateRes.status} while updating the webhook.`)
      }
      await updateRes.body?.cancel().catch(() => {})
      return
    }

    const createRes = await fetch(`${GITHUB_API}/repos/${repoPath}/hooks`, {
      method: 'POST',
      headers: githubHeaders(token, true),
      body: JSON.stringify({ name: 'web', active: true, events: ['pull_request'], config }),
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!createRes.ok) {
      await createRes.body?.cancel().catch(() => {})
      if (createRes.status === 403 || createRes.status === 404) {
        throw webhookError('GitHub denied webhook creation (admin access is required for this repository).')
      }
      throw webhookError(`GitHub returned HTTP ${createRes.status} while creating the webhook.`)
    }
    await createRes.body?.cancel().catch(() => {})
  } finally {
    clearTimeout(timeoutId)
  }
}

/** Turns PR checks on or off for one project, first making sure GitHub will send its events. */
export async function setPullRequestChecks(
  userId: string,
  project: { id: string; repoFullName: string },
  enabled: boolean
): Promise<void> {
  if (enabled) {
    if (!env.GITHUB_WEBHOOK_SECRET) {
      throw webhookError('GITHUB_WEBHOOK_SECRET is not configured on this server.')
    }
    const { token } = await resolveGitHubToken(userId)
    if (!token) throw webhookError('Connect a GitHub account before enabling PR checks.')

    if (isAppToken(token)) {
      // The App has one webhook for every repository it is installed on.
      const repos = await listInstalledRepositories(token)
      const name = project.repoFullName.toLowerCase()
      if (!repos?.some((repo) => repo.full_name.toLowerCase() === name)) {
        throw webhookError(`Give Arbor access to ${project.repoFullName} first: Settings, Connections, Choose repositories.`)
      }
    } else {
      await ensureRepositoryWebhook(token, project.repoFullName)
    }
  }
  await prisma.project.update({ where: { id: project.id }, data: { prChecksEnabled: enabled } })
}
