import { TRPCError } from '@trpc/server'
import { env } from '@/lib/env'

const TIMEOUT_MS = 8_000
const PAGE_SIZE = 100
/** shortcut: 2,000 repositories per installation, add search-as-you-type when someone needs more. */
const MAX_PAGES = 20

export interface RawRepo {
  id: number
  name: string
  full_name: string
  html_url: string
  default_branch: string
  private: boolean
  description: string | null
  language: string | null
  updated_at: string
}

export interface UserTokens {
  accessToken: string
  refreshToken: string | null
  expiresAt: Date | null
}

/** GitHub App user tokens start with ghu_; OAuth App and personal tokens use other prefixes. */
export function isAppToken(token: string): boolean {
  return token.startsWith('ghu_')
}

/** Where a user picks the repositories Arbor may reach; null when the server uses an OAuth App. */
export function appInstallUrl(): string | null {
  return env.GITHUB_APP_SLUG
    ? `https://github.com/apps/${encodeURIComponent(env.GITHUB_APP_SLUG)}/installations/new`
    : null
}

/** Exchanges a refresh token. GitHub accepts each one once, so callers must hold a lock. */
export async function refreshUserToken(refreshToken: string): Promise<UserTokens> {
  let body: { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
  try {
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'Arbor-App' },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (response.status >= 500) throw new Error(`HTTP ${response.status}`)
    body = await response.json()
  } catch {
    throw new TRPCError({ code: 'BAD_GATEWAY', message: 'GitHub did not respond while renewing access. Try again.' })
  }
  // GitHub reports a rejected refresh token with HTTP 200 and an error field.
  if (!body.access_token) {
    console.warn('[github-app] Token renewal rejected:', body.error ?? 'unknown error')
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'Your GitHub access has expired. Reconnect GitHub in Settings.',
    })
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: body.expires_in ? new Date(Date.now() + body.expires_in * 1000) : null,
  }
}

async function getPage<T>(token: string, path: string): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Arbor-App',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`GitHub API returned HTTP ${response.status}.`)
  return response.json() as Promise<T>
}

/** Repositories that both the user and the installed App can access, or null when it is not installed. */
export async function listInstalledRepositories(token: string): Promise<RawRepo[] | null> {
  const { installations } = await getPage<{ installations: { id: number; suspended_at: string | null }[] }>(
    token,
    `/user/installations?per_page=${PAGE_SIZE}`
  )
  const active = installations.filter((installation) => !installation.suspended_at)
  if (active.length === 0) return null

  const lists = await Promise.all(
    active.map(async ({ id }) => {
      const found: RawRepo[] = []
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { repositories } = await getPage<{ repositories: RawRepo[] }>(
          token,
          `/user/installations/${id}/repositories?per_page=${PAGE_SIZE}&page=${page}`
        )
        found.push(...repositories)
        if (repositories.length < PAGE_SIZE) break
      }
      return found
    })
  )
  return lists.flat().sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}
