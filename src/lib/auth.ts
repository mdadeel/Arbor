import type { NextAuthOptions } from 'next-auth'
import GitHubProvider from 'next-auth/providers/github'
import { env } from '@/lib/env'
import { encrypt } from '@/lib/crypto'
import { prisma } from '@/lib/prisma'

export const authOptions: NextAuthOptions = {
  secret: env.NEXTAUTH_SECRET,
  session: { strategy: 'jwt' },
  // NextAuth debug logs OAuth tokens and client secrets — opt in explicitly.
  debug: process.env.NEXTAUTH_DEBUG === 'true',
  providers: [
    GitHubProvider({
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      authorization: { params: { scope: 'read:user user:email repo' } },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      try {
        if (account?.provider !== 'github' || !profile) return false

        const githubProfile = profile as { id?: number | string; login?: string }
        const githubId = Number(githubProfile.id)
        if (!githubId || isNaN(githubId)) {
          console.error('[NextAuth:signIn] Missing valid githubId in profile:', profile)
          return false
        }

        const githubUsername = String(githubProfile.login ?? user.name ?? '')
        const email = user.email ?? `${githubUsername}@users.noreply.github.com`

        let encryptedToken: string | undefined
        if (account.access_token) {
          try {
            encryptedToken = encrypt(account.access_token)
          } catch (encErr) {
            console.warn('[NextAuth:signIn] Warning: Failed to encrypt GitHub access token:', encErr)
          }
        }

        const data = {
          email,
          name: user.name ?? githubUsername,
          avatarUrl: user.image,
          githubUsername,
          githubAccessToken: encryptedToken,
          tokenScope: account.scope,
        }

        // Match strictly by immutable githubId to prevent email-based account takeover.
        let dbUser = await prisma.user.findUnique({
          where: { githubId },
        })

        if (dbUser) {
          dbUser = await prisma.user.update({
            where: { id: dbUser.id },
            data,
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

        if (encryptedToken && githubUsername && dbUser?.id) {
          await prisma.gitHubAccount.upsert({
            where: {
              userId_username: {
                userId: dbUser.id,
                username: githubUsername,
              },
            },
            update: {
              accessToken: encryptedToken,
              tokenType: 'oauth',
              avatarUrl: user.image,
              scope: account.scope,
            },
            create: {
              userId: dbUser.id,
              username: githubUsername,
              accountName: 'Primary (OAuth)',
              accessToken: encryptedToken,
              tokenType: 'oauth',
              avatarUrl: user.image,
              scope: account.scope,
              isDefault: true,
            },
          }).catch((accErr) => {
            console.warn('[NextAuth:signIn] Non-fatal error creating gitHubAccount record:', accErr)
          })
        }

        return true
      } catch (err) {
        console.error('[NextAuth:signIn] Error processing GitHub sign-in:', err)
        // Redirect to an error page instead of throwing an unhandled exception (HTTP 500).
        return '/login?error=Callback'
      }
    },

    async jwt({ token, user, account, profile }) {
      try {
        if (user?.id) {
          token.userId = user.id
        }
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
      } catch (err) {
        console.error('[NextAuth:jwt] Error fetching user in jwt callback:', err)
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
