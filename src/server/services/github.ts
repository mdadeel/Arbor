import { prisma } from '@/lib/prisma'
import { encrypt, decrypt } from '@/lib/crypto'
import { isAppToken, listInstalledRepositories, refreshUserToken, type RawRepo } from './github-app'

/** Longer than one scan, so a token cannot expire halfway through it. */
const RENEW_BEFORE_MS = 10 * 60_000

export type GitHubRepo = {
  id: number
  name: string
  fullName: string
  url: string
  defaultBranch: string
  private: boolean
  description: string | null
  language: string | null
  updatedAt: string
}

export type GitHubAccountSummary = {
  id: string
  username: string
  accountName: string | null
  tokenType: string
  avatarUrl: string | null
  scope: string | null
  isDefault: boolean
  createdAt: Date
  updatedAt: Date
  status?: 'healthy' | 'expired' | 'rate_limited' | 'error'
}

export interface TokenValidationResult {
  valid: boolean
  username?: string
  name?: string
  avatarUrl?: string
  scopes?: string[]
  error?: string
}

/**
 * Validates a GitHub token against GitHub's API using the mandatory User-Agent header.
 */
function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Failed to connect to GitHub'
}

export async function validateGitHubToken(token: string): Promise<TokenValidationResult> {
  try {
    const res = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Arbor-App',
      },
      cache: 'no-store',
    })

    if (res.status === 401) {
      return { valid: false, error: 'Token is invalid or expired (401 Bad credentials)' }
    }

    if (res.status === 403) {
      const remaining = res.headers.get('x-ratelimit-remaining')
      if (remaining === '0') {
        return { valid: false, error: 'GitHub API rate limit exceeded' }
      }
      return { valid: false, error: 'Access forbidden (403). Check token permissions.' }
    }

    if (!res.ok) {
      return { valid: false, error: `GitHub API error: ${res.status}` }
    }

    const data = await res.json()
    const scopesHeader = res.headers.get('x-oauth-scopes')
    const scopes = scopesHeader ? scopesHeader.split(',').map((s) => s.trim()) : []

    return {
      valid: true,
      username: data.login,
      name: data.name ?? data.login,
      avatarUrl: data.avatar_url,
      scopes,
    }
  } catch (err: unknown) {
    return { valid: false, error: errorMessage(err) }
  }
}

/**
 * List all connected GitHub accounts for a user.
 * Automatically migrates/seeds from legacy User.githubAccessToken if no accounts exist yet.
 */
export async function listUserAccounts(userId: string): Promise<GitHubAccountSummary[]> {
  let accounts = await prisma.gitHubAccount.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  })

  // Auto-seed from legacy User.githubAccessToken if accounts table is empty
  if (accounts.length === 0) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        githubAccessToken: true,
        githubUsername: true,
        avatarUrl: true,
        tokenScope: true,
      },
    })

    if (user?.githubAccessToken) {
      const created = await prisma.gitHubAccount.create({
        data: {
          userId,
          username: user.githubUsername,
          accountName: 'Primary (OAuth)',
          accessToken: user.githubAccessToken,
          tokenType: 'oauth',
          avatarUrl: user.avatarUrl,
          scope: user.tokenScope,
          isDefault: true,
        },
      })
      accounts = [created]
    }
  }

  return accounts.map((a) => ({
    id: a.id,
    username: a.username,
    accountName: a.accountName,
    tokenType: a.tokenType,
    avatarUrl: a.avatarUrl,
    scope: a.scope,
    isDefault: a.isDefault,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  }))
}

/**
 * Connects a new GitHub account using a Personal Access Token or OAuth token.
 */
export async function addGitHubAccount(
  userId: string,
  input: {
    token: string
    accountName?: string
  }
) {
  const token = input.token.trim()
  if (!token) {
    throw new Error('Access token is required')
  }

  // Validate token against GitHub
  const validation = await validateGitHubToken(token)
  if (!validation.valid || !validation.username) {
    throw new Error(validation.error ?? 'Invalid GitHub token')
  }

  const existingAccounts = await prisma.gitHubAccount.findMany({
    where: { userId },
  })

  // First account is default
  const isDefault = existingAccounts.length === 0

  const encryptedToken = encrypt(token)
  const defaultLabel = input.accountName?.trim() || `${validation.username} (PAT)`

  const account = await prisma.gitHubAccount.upsert({
    where: {
      userId_username: {
        userId,
        username: validation.username,
      },
    },
    update: {
      accessToken: encryptedToken,
      refreshToken: null,
      tokenExpiresAt: null,
      accountName: defaultLabel,
      tokenType: 'pat',
      avatarUrl: validation.avatarUrl,
      scope: validation.scopes?.join(', '),
      ...(isDefault ? { isDefault: true } : {}),
    },
    create: {
      userId,
      username: validation.username,
      accountName: defaultLabel,
      accessToken: encryptedToken,
      tokenType: 'pat',
      avatarUrl: validation.avatarUrl,
      scope: validation.scopes?.join(', '),
      isDefault,
    },
  })

  // The user profile shows the default account
  if (isDefault || account.isDefault) {
    await prisma.user.update({
      where: { id: userId },
      data: {
        githubUsername: validation.username,
        avatarUrl: validation.avatarUrl ?? undefined,
        tokenScope: validation.scopes?.join(', '),
      },
    })
  }

  return {
    id: account.id,
    username: account.username,
    accountName: account.accountName,
    tokenType: account.tokenType,
    avatarUrl: account.avatarUrl,
    isDefault: account.isDefault,
  }
}

/**
 * Removes / disconnects a GitHub account.
 */
export async function removeGitHubAccount(userId: string, accountId: string) {
  const account = await prisma.gitHubAccount.findFirst({
    where: { id: accountId, userId },
  })

  if (!account) {
    throw new Error('GitHub account not found')
  }

  await prisma.gitHubAccount.delete({
    where: { id: accountId },
  })

  // Check remaining accounts
  const remaining = await prisma.gitHubAccount.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  })

  if (remaining.length === 0) {
    // Disconnected all accounts
    await prisma.user.update({
      where: { id: userId },
      data: {
        githubAccessToken: null,
        tokenExpiresAt: null,
        tokenScope: null,
      },
    })
  } else if (account.isDefault) {
    // Promote the first remaining account to default
    const nextDefault = remaining[0]
    await prisma.gitHubAccount.update({
      where: { id: nextDefault.id },
      data: { isDefault: true },
    })
    await prisma.user.update({
      where: { id: userId },
      data: {
        githubUsername: nextDefault.username,
        avatarUrl: nextDefault.avatarUrl ?? undefined,
        tokenScope: nextDefault.scope,
      },
    })
  }

  return { success: true }
}

/**
 * Sets an account as the user's primary/default GitHub account.
 */
export async function setDefaultGitHubAccount(userId: string, accountId: string) {
  const account = await prisma.gitHubAccount.findFirst({
    where: { id: accountId, userId },
  })

  if (!account) {
    throw new Error('GitHub account not found')
  }

  await prisma.$transaction([
    prisma.gitHubAccount.updateMany({
      where: { userId },
      data: { isDefault: false },
    }),
    prisma.gitHubAccount.update({
      where: { id: accountId },
      data: { isDefault: true },
    }),
    prisma.user.update({
      where: { id: userId },
      data: {
        githubUsername: account.username,
        avatarUrl: account.avatarUrl ?? undefined,
        tokenScope: account.scope,
      },
    }),
  ])

  return { success: true }
}

/**
 * Tests connection health of a specific account.
 */
export async function checkAccountHealth(userId: string, accountId: string) {
  const account = await prisma.gitHubAccount.findFirst({
    where: { id: accountId, userId },
  })

  if (!account) {
    throw new Error('GitHub account not found')
  }

  const validation: TokenValidationResult = await currentToken(account)
    .then(validateGitHubToken)
    .catch((error: unknown) => ({ valid: false, error: error instanceof Error ? error.message : 'Connection failed' }))

  return {
    id: account.id,
    username: account.username,
    valid: validation.valid,
    error: validation.error,
    scopes: validation.scopes,
  }
}

type StoredToken = { id: string; accessToken: string; refreshToken: string | null; tokenExpiresAt: Date | null }

function needsRenewal(account: StoredToken): account is StoredToken & { refreshToken: string } {
  return Boolean(
    account.refreshToken && account.tokenExpiresAt && account.tokenExpiresAt.getTime() - Date.now() < RENEW_BEFORE_MS
  )
}

/** Decrypts an account's token, renewing it first when it is about to expire. */
async function currentToken(account: StoredToken): Promise<string> {
  if (!needsRenewal(account)) return decrypt(account.accessToken)
  return prisma.$transaction(
    async (tx) => {
      // This update locks the row: a refresh token works once, so parallel scans must take turns.
      const locked = await tx.gitHubAccount.update({ where: { id: account.id }, data: { updatedAt: new Date() } })
      if (!needsRenewal(locked)) return decrypt(locked.accessToken)
      const renewed = await refreshUserToken(decrypt(locked.refreshToken))
      await tx.gitHubAccount.update({
        where: { id: account.id },
        data: {
          accessToken: encrypt(renewed.accessToken),
          refreshToken: renewed.refreshToken ? encrypt(renewed.refreshToken) : null,
          tokenExpiresAt: renewed.expiresAt,
        },
      })
      return renewed.accessToken
    },
    { maxWait: 10_000, timeout: 20_000 }
  )
}

/**
 * Resolves a GitHub access token for a user, checking explicitly specified account,
 * user default account, any account, and finally the legacy User.githubAccessToken.
 */
export async function resolveGitHubToken(
  userId: string,
  accountId?: string | null
): Promise<{ token: string | null; accountId: string | null }> {
  let targetAccount = null

  if (accountId) {
    targetAccount = await prisma.gitHubAccount.findFirst({
      where: { id: accountId, userId },
    })
  } else {
    // Try default account
    targetAccount = await prisma.gitHubAccount.findFirst({
      where: { userId, isDefault: true },
    })

    // If no default account, check any account
    if (!targetAccount) {
      targetAccount = await prisma.gitHubAccount.findFirst({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      })
    }
  }

  if (targetAccount?.accessToken) {
    return {
      token: await currentToken(targetAccount),
      accountId: targetAccount.id,
    }
  }

  // Check fallback user.githubAccessToken
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (user?.githubAccessToken) {
    return {
      token: decrypt(user.githubAccessToken),
      accountId: null,
    }
  }

  return { token: null, accountId: null }
}

/**
 * Result structure when listing user repositories, with fallback awareness.
 */
export type ListReposResult = {
  repos: GitHubRepo[]
  isPublicFallback: boolean
  warning?: string
  username?: string
  /** The user signed in with the GitHub App but has not installed it on any repository. */
  needsInstall?: boolean
}

/**
 * Lists repositories for a specific GitHub account or the default account.
 * If authentication fails or token is expired, gracefully falls back to public repositories
 * so the user is not completely blocked.
 */
export async function listUserRepos(
  userId: string,
  accountId?: string
): Promise<ListReposResult> {
  let targetAccount = null
  if (accountId) {
    targetAccount = await prisma.gitHubAccount.findFirst({
      where: { id: accountId, userId },
    })
  } else {
    targetAccount = await prisma.gitHubAccount.findFirst({
      where: { userId, isDefault: true },
    })
    if (!targetAccount) {
      targetAccount = await prisma.gitHubAccount.findFirst({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      })
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { githubUsername: true, githubAccessToken: true },
  })

  const username = targetAccount?.username ?? user?.githubUsername ?? undefined
  const mapRepos = (raw: RawRepo[]): GitHubRepo[] =>
    raw.map((r) => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      url: r.html_url,
      defaultBranch: r.default_branch,
      private: r.private,
      description: r.description,
      language: r.language,
      updatedAt: r.updated_at,
    }))

  const fetchPublicFallback = async (warnMsg: string): Promise<ListReposResult> => {
    if (!username) {
      throw new Error(warnMsg)
    }

    try {
      const publicRes = await fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Arbor-App',
          },
          cache: 'no-store',
        }
      )

      if (!publicRes.ok) {
        throw new Error(warnMsg)
      }

      const publicRepos = (await publicRes.json()) as RawRepo[]
      return {
        repos: mapRepos(publicRepos),
        isPublicFallback: true,
        username,
        warning: warnMsg,
      }
    } catch {
      throw new Error(warnMsg)
    }
  }

  let token: string | null = null
  try {
    if (targetAccount?.accessToken) token = await currentToken(targetAccount)
    else if (user?.githubAccessToken) token = decrypt(user.githubAccessToken)
  } catch (error) {
    return fetchPublicFallback(error instanceof Error ? error.message : 'GitHub access could not be renewed.')
  }

  if (!token) {
    return fetchPublicFallback(
      'GitHub account is not connected with a valid token. Showing public repositories. Re-authenticate or enter a Personal Access Token in Settings to view private repositories.'
    )
  }

  try {
    if (isAppToken(token)) {
      const installed = await listInstalledRepositories(token)
      if (installed) return { repos: mapRepos(installed), isPublicFallback: false, username }
      const fallback = await fetchPublicFallback(
        'Choose which repositories Arbor can access to scan private code. Until then, only your public repositories are listed.'
      )
      return { ...fallback, needsInstall: true }
    }

    const res = await fetch(
      'https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member',
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Arbor-App',
        },
        cache: 'no-store',
      }
    )

    if (res.status === 401) {
      return fetchPublicFallback(
        'GitHub authentication token is expired or invalid. Showing your public repositories. Reconnect your GitHub account or update your access token in Settings to access private repositories.'
      )
    }

    if (res.status === 403) {
      const remaining = res.headers.get('x-ratelimit-remaining')
      if (remaining === '0') {
        return fetchPublicFallback(
          'GitHub API rate limit exceeded for authenticated requests. Showing public repositories.'
        )
      }
      return fetchPublicFallback(
        'GitHub API access forbidden (403). Check account permissions. Showing public repositories.'
      )
    }

    if (!res.ok) {
      return fetchPublicFallback(
        `GitHub API returned ${res.status}: ${res.statusText}. Showing public repositories.`
      )
    }

    const repos = (await res.json()) as RawRepo[]
    return {
      repos: mapRepos(repos),
      isPublicFallback: false,
      username,
    }
  } catch (err: unknown) {
    return fetchPublicFallback(errorMessage(err))
  }
}

