import fs from 'node:fs'
import path from 'node:path'
import { simpleGit } from 'simple-git'
import { env } from '@/lib/env'
import { normalizeGitHubRepoUrl } from '@/lib/github-repo'
import { gitPathEnv } from './git-env'

export interface CloneResult {
  sha: string
  message: string
  /** GitHub's visibility from the pre-clone metadata lookup; null when it could not be read. */
  repoPrivate: boolean | null
}

export interface CloneRepoOptions {
  repoUrl: string
  repoFullName: string
  branch: string
  destination: string
  token?: string
  /** When set, clones GitHub's `refs/pull/<n>/head` instead of `branch`. */
  pullRequestNumber?: number
}

function githubRepoPath(repoFullName: string): string {
  return repoFullName.split('/').map(encodeURIComponent).join('/')
}

/**
 * GET /repos/{owner}/{repo}, with the token first and anonymously when the token is
 * expired or under-scoped (a public repository is still readable without it).
 */
async function requestRepositoryMetadata(repoPath: string, signal: AbortSignal, token?: string): Promise<Response> {
  const request = (accessToken?: string) => fetch(`https://api.github.com/repos/${repoPath}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Arbor-Repository-Analyzer',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    redirect: 'error',
    signal,
    cache: 'no-store',
  })
  const response = await request(token)
  if (token && [401, 403, 404].includes(response.status)) {
    await response.body?.cancel()
    return request()
  }
  return response
}

function visibilityFrom(metadata: { private?: unknown }): boolean | null {
  return typeof metadata.private === 'boolean' ? metadata.private : null
}

/**
 * Reads a repository's visibility from GitHub rather than trusting a client-supplied
 * flag. Returns null when GitHub cannot be reached or does not show the repository;
 * callers should then treat the repository as private (fail closed).
 */
export async function fetchRepositoryPrivacy(repoFullName: string, token?: string): Promise<boolean | null> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 8_000)
  try {
    const response = await requestRepositoryMetadata(githubRepoPath(repoFullName), controller.signal, token)
    if (!response.ok) {
      await response.body?.cancel()
      return null
    }
    return visibilityFrom((await response.json()) as { private?: unknown })
  } catch {
    return null
  } finally {
    clearTimeout(timeoutId)
  }
}

/** Fails when the repository is above the size limit; returns its visibility when known. */
async function assertRepositoryWithinSizeLimit(repoFullName: string, token?: string): Promise<boolean | null> {
  const repoPath = githubRepoPath(repoFullName)
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 8_000)

  try {
    const response = await requestRepositoryMetadata(repoPath, controller.signal, token)

    if (response.status === 404) {
      await response.body?.cancel()
      // A missing repository will fail the clone anyway — fail fast with the
      // clearer cause instead of a generic clone error.
      throw new Error(`Repository not found on GitHub (HTTP 404). Check the repository URL and access permissions.`)
    }
    if (!response.ok) {
      // Rate limits (403) and GitHub incidents (5xx) are transient and do not
      // mean the repository is too large. Warn and let the clone proceed — it
      // has its own timeout, and file-count/size caps bound the analysis.
      await response.body?.cancel()
      const hint = response.status === 403 ? 'rate limit' : `HTTP ${response.status}`
      console.warn(`[clone] Skipping GitHub size pre-check for ${repoPath} (${hint}); relying on clone timeout and file caps.`)
      return null
    }

    const metadata = (await response.json()) as { size?: unknown; private?: unknown }
    const repoPrivate = visibilityFrom(metadata)
    if (typeof metadata.size !== 'number' || !Number.isFinite(metadata.size) || metadata.size < 0) {
      console.warn(`[clone] GitHub returned invalid repository size metadata for ${repoPath}; skipping size pre-check.`)
      return repoPrivate
    }

    const maxKilobytes = env.MAX_REPO_SIZE_MB * 1024
    if (metadata.size > maxKilobytes) {
      throw new Error(
        `Repository is ${Math.ceil(metadata.size / 1024)} MiB, above Arbor's ${env.MAX_REPO_SIZE_MB} MiB analysis limit.`
      )
    }
    return repoPrivate
  } finally {
    clearTimeout(timeoutId)
  }
}

export async function cloneRepo(opts: CloneRepoOptions): Promise<CloneResult> {
  const pullRequestNumber = opts.pullRequestNumber
  if (pullRequestNumber !== undefined) {
    if (!Number.isInteger(pullRequestNumber) || pullRequestNumber <= 0) {
      throw new Error(`Invalid pull request number '${pullRequestNumber}'`)
    }
  } else if (!opts.branch || opts.branch.startsWith('-') || /[\s\0~^:?*\[\\]/.test(opts.branch)) {
    throw new Error(`Invalid branch name '${opts.branch}'`)
  }

  const repoUrl = normalizeGitHubRepoUrl(opts.repoUrl, opts.repoFullName)
  const repoPrivate = await assertRepositoryWithinSizeLimit(opts.repoFullName, opts.token)

  const timeoutOptions = {
    timeout: { block: env.CLONE_TIMEOUT * 1000 },
    maxConcurrentProcesses: 1,
    // simple-git v4 blocks GIT_* env vars unless explicitly allowlisted.
    allowEnvironment: ['GIT_SSL_CAINFO', 'GIT_TERMINAL_PROMPT', 'GIT_ASKPASS', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_VALUE_1'],
    unsafe: { allowUnsafeAskPass: true, allowUnsafeConfigEnvCount: true, allowUnsafeCredentialHelper: true },
  }
  // Some hosts (e.g. an IDE terminal) provide GIT_ASKPASS for credential
  // lookup. simple-git replaces the child env, so forward it explicitly.
  const baseGitEnv = {
    ...gitPathEnv(),
    ...(process.env.GIT_ASKPASS ? { GIT_ASKPASS: process.env.GIT_ASKPASS } : {}),
    GIT_TERMINAL_PROMPT: '0',
    // Never fall back to a GitHub login saved on the host: it could expose the operator's repositories.
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'credential.helper',
    GIT_CONFIG_VALUE_0: '',
  }
  const credentialEnv = opts.token
    ? {
        ...baseGitEnv,
        GIT_CONFIG_COUNT: '2',
        GIT_CONFIG_KEY_1: 'http.https://github.com/.extraheader',
        GIT_CONFIG_VALUE_1: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${opts.token}`).toString('base64')}`,
      }
    : baseGitEnv

  const cloneAttempt = async (useCredential: boolean): Promise<string> => {
    fs.rmSync(opts.destination, { recursive: true, force: true })
    fs.mkdirSync(opts.destination, { recursive: true })
    const gitEnv = useCredential ? credentialEnv : baseGitEnv
    if (pullRequestNumber !== undefined) {
      // Fork PR heads live at refs/pull/<n>/head on the base repository.
      const prGit = simpleGit(opts.destination, timeoutOptions).env(gitEnv)
      await prGit.init()
      await prGit.addRemote('origin', repoUrl)
      await prGit.fetch(['--depth=100', '--no-tags', 'origin', `refs/pull/${pullRequestNumber}/head`])
      await prGit.checkout(['--detach', 'FETCH_HEAD'])
      return (await prGit.revparse(['HEAD'])).trim()
    }
    const cloneGit = simpleGit(timeoutOptions).env(gitEnv)
    await cloneGit.clone(repoUrl, opts.destination, [
      '--depth', '100',
      '--single-branch',
      '--no-tags',
      '--branch', opts.branch,
    ])
    const repoGit = simpleGit(opts.destination, timeoutOptions).env(gitEnv)
    return (await repoGit.revparse(['HEAD'])).trim()
  }

  let sha: string
  try {
    sha = await cloneAttempt(Boolean(opts.token))
  } catch (error) {
    if (!opts.token) throw error
    // Public repositories remain analyzable with anonymous GitHub access when a
    // stored token has expired or lacks repository-read permissions.
    sha = await cloneAttempt(false)
  }

  // Keep `.git` for the worker's bounded churn lookup; the analysis runner
  // deletes the whole destination directory in its `finally` cleanup.
  return { sha: sha.slice(0, 40), message: 'cloned', repoPrivate }
}

/** A per-analysis path prevents overlapping workers from deleting each other's clone. */
export function repoDirFor(analysisId: string): string {
  const sanitized = analysisId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120)
  if (!sanitized) throw new Error('Invalid analysis id for clone directory.')
  // Absolute with drive letter: Git for Windows treats an empty "\\tmp\\x" as not empty.
  return path.resolve(env.CLONE_BASE_DIR, sanitized)
}
