import { PrismaClient } from '@prisma/client'

/**
 * Serverless functions (Vercel) should use 1 connection per instance; local
 * development uses a small pool. Keep the URL unchanged when already configured.
 */
function datasourceUrl(): string | undefined {
  const rawUrl = process.env.DATABASE_URL
  if (!rawUrl || rawUrl.includes('connection_limit=')) return rawUrl
  const limit = process.env.VERCEL ? '1' : '7'
  return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}connection_limit=${limit}&pool_timeout=15`
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(
    process.env.DATABASE_URL
      ? { datasources: { db: { url: datasourceUrl() } } }
      : undefined
  )

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
