import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/env', () => ({
  env: {
    GITHUB_CLIENT_ID: 'mock_gh_client_id',
    GITHUB_CLIENT_SECRET: 'mock_gh_client_secret',
    NEXTAUTH_SECRET: 'mock_nextauth_secret',
  },
  githubConfigured: true,
}))

vi.mock('@/lib/crypto', () => ({
  encrypt: vi.fn((val: string) => `encrypted_${val}`),
  decrypt: vi.fn((val: string) => val.replace('encrypted_', '')),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    gitHubAccount: {
      upsert: vi.fn().mockResolvedValue({ id: 'mock-gh-acc' }),
      count: vi.fn().mockResolvedValue(0),
    },
  },
}))

import { authOptions } from './auth'
import { prisma } from '@/lib/prisma'

const callSignIn = async (params: any) => {
  const cb = authOptions.callbacks?.signIn as any
  return cb(params)
}

const callJwt = async (params: any) => {
  const cb = authOptions.callbacks?.jwt as any
  return cb(params)
}

const callSession = async (params: any) => {
  const cb = authOptions.callbacks?.session as any
  return cb(params)
}

describe('authOptions callbacks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('only registers the GitHub provider', () => {
    expect(authOptions.providers.map((provider: any) => provider.id)).toEqual(['github'])
  })

  describe('signIn callback', () => {
    it('returns false when provider is not github or profile is missing', async () => {
      const result = await callSignIn({
        user: { id: '1' },
        account: { provider: 'google', type: 'oauth' },
        profile: undefined,
      })

      expect(result).toBe(false)
    })

    it('updates existing returning user matched by githubId', async () => {
      const existingUser = {
        id: 'user-cuid-existing',
        email: 'adeel@example.com',
        name: 'Adeel',
        githubId: 12345,
      }

      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(existingUser as any)
      vi.mocked(prisma.user.update).mockResolvedValueOnce({
        ...existingUser,
        name: 'adeel',
      } as any)

      const result = await callSignIn({
        user: { id: 'gh-1', name: 'adeel', email: 'adeel@example.com' },
        account: { provider: 'github', type: 'oauth', access_token: 'ghp_secret' },
        profile: { id: 12345, login: 'adeel' },
      })

      expect(result).toBe(true)
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { githubId: 12345 } })
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-cuid-existing' },
          data: expect.objectContaining({ githubUsername: 'adeel', email: 'adeel@example.com' }),
        })
      )
      expect(prisma.user.create).not.toHaveBeenCalled()
      expect(prisma.gitHubAccount.upsert).toHaveBeenCalledOnce()
    })

    it('rejects sign-in when email is already linked to a different githubId', async () => {
      vi.mocked(prisma.user.findUnique)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'user-cuid-existing' } as any)

      const result = await callSignIn({
        user: { id: 'gh-attacker', name: 'other', email: 'adeel@example.com' },
        account: { provider: 'github', type: 'oauth', access_token: 'ghp_other' },
        profile: { id: 99999, login: 'other' },
      })

      expect(result).toBe('/login?error=OAuthAccountNotLinked')
      expect(prisma.user.update).not.toHaveBeenCalled()
      expect(prisma.user.create).not.toHaveBeenCalled()
      expect(prisma.gitHubAccount.upsert).not.toHaveBeenCalled()
    })

    it('creates new user when no matching user is found', async () => {
      vi.mocked(prisma.user.findUnique)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
      vi.mocked(prisma.user.create).mockResolvedValueOnce({
        id: 'new-user-cuid',
        email: 'newbie@example.com',
        name: 'Newbie',
        githubId: 54321,
      } as any)

      const result = await callSignIn({
        user: { id: 'gh-2', name: 'newbie', email: 'newbie@example.com' },
        account: { provider: 'github', type: 'oauth', access_token: 'ghp_secret' },
        profile: { id: 54321, login: 'newbie' },
      })

      expect(result).toBe(true)
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ githubId: 54321, email: 'newbie@example.com' }),
        })
      )
      expect(prisma.gitHubAccount.upsert).toHaveBeenCalledOnce()
    })

    it('stores GitHub App tokens encrypted with their expiry, in one place only', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 'u1' } as any)
      vi.mocked(prisma.user.update).mockResolvedValueOnce({ id: 'u1' } as any)

      await callSignIn({
        user: { name: 'dev', email: 'dev@example.com' },
        account: { provider: 'github', access_token: 'ghu_a', refresh_token: 'ghr_b', expires_at: 1_800_000_000, scope: '' },
        profile: { id: 1, login: 'dev' },
      })

      expect(vi.mocked(prisma.gitHubAccount.upsert).mock.calls[0][0].update).toMatchObject({
        accessToken: 'encrypted_ghu_a',
        refreshToken: 'encrypted_ghr_b',
        tokenExpiresAt: new Date(1_800_000_000_000),
        tokenType: 'app',
      })
      expect(vi.mocked(prisma.user.update).mock.calls[0][0].data).toMatchObject({ githubAccessToken: null })
    })

    it('keeps the stored email when GitHub does not share one', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 'u1', email: 'real@example.com' } as any)
      vi.mocked(prisma.user.update).mockResolvedValueOnce({ id: 'u1' } as any)

      await callSignIn({
        user: { name: 'dev', email: null },
        account: { provider: 'github', access_token: 'ghu_a' },
        profile: { id: 1, login: 'dev' },
      })

      expect(vi.mocked(prisma.user.update).mock.calls[0][0].data.email).toBeUndefined()
    })

    it.each([[0, true], [1, false]])('with %i default connections, a new one has isDefault %s', async (defaults, isDefault) => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 'u1' } as any)
      vi.mocked(prisma.user.update).mockResolvedValueOnce({ id: 'u1' } as any)
      vi.mocked(prisma.gitHubAccount.count).mockResolvedValueOnce(defaults)

      await callSignIn({
        user: { name: 'dev', email: 'dev@example.com' },
        account: { provider: 'github', access_token: 'ghu_a' },
        profile: { id: 1, login: 'renamed' },
      })

      expect(vi.mocked(prisma.gitHubAccount.upsert).mock.calls[0][0].create.isDefault).toBe(isDefault)
    })

    it('fails the sign-in when the token cannot be saved', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 'u1' } as any)
      vi.mocked(prisma.user.update).mockResolvedValueOnce({ id: 'u1' } as any)
      vi.mocked(prisma.gitHubAccount.upsert).mockRejectedValueOnce(new Error('db down'))

      const result = await callSignIn({
        user: { name: 'dev', email: 'dev@example.com' },
        account: { provider: 'github', access_token: 'ghu_a' },
        profile: { id: 1, login: 'dev' },
      })

      expect(result).toBe('/login?error=Callback')
    })

    it('handles database errors gracefully without throwing an exception', async () => {
      vi.mocked(prisma.user.findUnique).mockRejectedValueOnce(new Error('Connection slot limit reached'))

      const result = await callSignIn({
        user: { id: 'gh-1', name: 'testuser', email: 'test@example.com' },
        account: { provider: 'github', type: 'oauth', access_token: 'ghp_secret' },
        profile: { id: 12345, login: 'testuser' },
      })

      // Must return redirect to login instead of throwing HTTP 500 error
      expect(result).toBe('/login?error=Callback')
    })
  })

  describe('jwt and session callbacks', () => {
    it('keeps the user id of an existing token', async () => {
      const token = await callJwt({ token: { userId: 'user-cuid-123' } })

      expect(token.userId).toBe('user-cuid-123')
    })

    it('fails the sign-in rather than using the GitHub id when the user lookup fails', async () => {
      vi.mocked(prisma.user.findUnique).mockRejectedValueOnce(new Error('db down'))

      await expect(
        callJwt({ token: {}, user: { id: '12345' }, account: { provider: 'github' }, profile: { id: 12345 } })
      ).rejects.toThrow('db down')
    })

    it('resolves user id strictly by githubId in jwt callback', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 'user-cuid-gh' } as any)

      const token = await callJwt({
        token: { email: 'adeel@example.com' },
        account: { provider: 'github' },
        profile: { id: 12345 },
      })

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { githubId: 12345 },
        select: { id: true },
      })
      expect(prisma.user.findFirst).not.toHaveBeenCalled()
      expect(token.userId).toBe('user-cuid-gh')
    })

    it('does not resolve user id from email alone in jwt callback', async () => {
      const token = await callJwt({
        token: { email: 'adeel@example.com' },
        account: { provider: 'github' },
      })

      expect(prisma.user.findUnique).not.toHaveBeenCalled()
      expect(prisma.user.findFirst).not.toHaveBeenCalled()
      expect(token.userId).toBeUndefined()
    })

    it('populates session user id from token', async () => {
      const session = await callSession({
        session: { user: { name: 'Adeel' }, expires: '2099-01-01' },
        token: { userId: 'user-cuid-123' },
      })

      expect(session.user.id).toBe('user-cuid-123')
    })
  })
})
