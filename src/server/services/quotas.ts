import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'

export const HOURLY_ANALYSIS_LIMIT = 10

const HOUR_MS = 60 * 60 * 1000

/**
 * Shared hourly analysis budget across manual scans and project-creation
 * auto-scans. Pull request checks have their own cap. Counted from durable Analysis rows in the last hour, so no
 * external queue or cache is required.
 */
export async function consumeAnalysisQuota(userId: string): Promise<void> {
  const since = new Date(Date.now() - HOUR_MS)
  const used = await prisma.analysis.count({
    where: { createdAt: { gte: since }, pullRequestNumber: null, project: { userId } },
  })
  if (used >= HOURLY_ANALYSIS_LIMIT) {
    throw new TRPCError({
      code: 'TOO_MANY_REQUESTS',
      message: `Analysis limit reached (${HOURLY_ANALYSIS_LIMIT} per hour). Please wait before triggering another scan.`,
    })
  }
}
