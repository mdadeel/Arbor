import type { NextAuthOptions } from 'next-auth'
import GitHubProvider from 'next-auth/providers/github'
import { env } from '@/lib/env'
import { encrypt } from '@/lib/crypto'
import { prisma } from '@/lib/prisma'
import { isAppToken } from '@/server/services/github-app'

export const authOptions: NextAuthOptions = {
  secret: env.NEXTAUTH_SECRET,
  session: { strategy: 'jwt' },
  // NextAuth debug logs OAuth tokens and client secrets — opt in explicitly.
  debug: process.env.NEXTAUTH_DEBUG === 'true',
  providers: [
    GitHubProvider({
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      // A GitHub App ignores scopes: its registration and the user's installation decide access.
      ...(env.GITHUB_APP_SLUG ? {} : { authorization: { params: { scope: 'read:user user:email repo' } } }),
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      try {
        if (account?.provider !== 'github' || !profile) return false

        const githubProfile = profile as { id?: number | string; login?: string }
        const githubId = Number(githubProfile.id)
        if (!githubId || isNaN(githubId)) {
          console.error('[NextAuth:signIn] Missing valid githubId in profile for login:', githubProfile.login ?? 'unknown')
          return false
        }

        const githubUsername = String(githubProfile.login ?? user.name ?? '')
        const email = user.email ?? `${githubUsername}@users.noreply.github.com`

        if (!account.access_token) return '/login?error=Callback'

        const data = {
          email,
          name: user.name ?? githubUsername,
          avatarUrl: user.image,
          githubUsername,
          // Tokens live on GitHubAccount only; a second copy would go stale when one is renewed.
          githubAccessToken: null,
        }

        // Match strictly by immutable githubId to prevent email-based account takeover.
        let dbUser = await prisma.user.findUnique({
          where: { githubId },
        })

        if (dbUser) {
          dbUser = await prisma.user.update({
            where: { id: dbUser.id },
            // Without a shared email, keep the stored one instead of the placeholder.
            data: { ...data, email: user.email ?? undefined },
          })
        } else {
          const emailOwner = await prisma.user.findUnique({
            where: { email },
            select: { id: true },
          })
          if (emailOwner) {
            console.warn('[NextAuth:signIn] Rejected sign-in: email is already associated with a different GitHub account')
            return '/login?error=OAuthAccountNotLinked'
          }
          dbUser = await prisma.user.create({
            data: {
              githubId,
              ...data,
            },
          })
        }

        const connection = {
          accountName: isAppToken(account.access_token) ? 'GitHub App' : 'Primary (OAuth)',
          accessToken: encrypt(account.access_token),
          refreshToken: account.refresh_token ? encrypt(account.refresh_token) : null,
          tokenExpiresAt: account.expires_at ? new Date(account.expires_at * 1000) : null,
          tokenType: isAppToken(account.access_token) ? 'app' : 'oauth',
          avatarUrl: user.image,
          scope: account.scope || null,
        }
        const defaults = await prisma.gitHubAccount.count({ where: { userId: dbUser.id, isDefault: true } })
        await prisma.gitHubAccount.upsert({
          where: { userId_username: { userId: dbUser.id, username: githubUsername } },
          update: connection,
          create: { ...connection, userId: dbUser.id, username: githubUsername, isDefault: defaults === 0 },
        })

        return true
      } catch (err) {
        console.error('[NextAuth:signIn] Error processing GitHub sign-in:', err)
        // Redirect to an error page instead of throwing an unhandled exception (HTTP 500).
        return '/login?error=Callback'
      }
    },

    // `user.id` here is GitHub's id, never ours. A failed lookup throws, so NextAuth fails the sign-in.
    async jwt({ token, account, profile }) {
      if (account && profile) {
        const githubProfile = profile as { id?: number | string }
        const gId = Number(githubProfile.id)
        if (gId && !isNaN(gId)) {
          const dbUser = await prisma.user.findUnique({
            where: { githubId: gId },
            select: { id: true },
          })
          if (dbUser) {
            token.userId = dbUser.id
          }
        }
      }
      return token
    },

    async session({ session, token }) {
      if (token.userId) session.user.id = token.userId
      return session
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
}
