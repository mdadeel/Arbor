import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { reportError } from '@/lib/rollbar'
import { QUEUE_BUDGET_MS, drainAnalysisQueue } from '@/server/services/analysis-queue'
import { runDueScheduledScans } from '@/server/services/scheduled-scans'

export const maxDuration = 300
export const dynamic = 'force-dynamic'

// A row still in cloning/analyzing after this long was abandoned by a crashed processor.
const STALE_ANALYSIS_MS = 15 * 60_000

/**
 * Serverless processor protected by an explicitly configured cron secret.
 * The DB row with status `queued` is the durable queue; claims are atomic, so
 * overlapping invocations are safe. Throughput is time-budget driven with a
 * hard job cap.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request.headers.get('authorization'), env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Reserve runtime for persistence/cleanup. Each analysis is claimed
  // atomically, so overlapping invocations never double-process.
  const deadline = Date.now() + QUEUE_BUDGET_MS

  await prisma.analysis.updateMany({
    where: {
      status: { in: ['cloning', 'analyzing'] },
      startedAt: { lt: new Date(Date.now() - STALE_ANALYSIS_MS) },
    },
    data: {
      status: 'failed',
      errorMessage: 'ANALYSIS_TIMEOUT: The analysis process stopped before completing. Start a new analysis to retry.',
      completedAt: new Date(),
    },
  }).catch((error) => {
    console.warn('[cron-worker] stale analysis cleanup failed:', error instanceof Error ? error.name : 'unknown')
    reportError(error, { stage: 'stale-analysis-cleanup' })
  })

  let scheduled = { queued: 0, skipped: 0 }
  try {
    scheduled = await runDueScheduledScans()
  } catch (error) {
    console.warn('[cron-worker] scheduled scan dispatch failed:', error instanceof Error ? error.name : 'unknown')
    reportError(error, { stage: 'scheduled-scans' })
  }

  const results = await drainAnalysisQueue(deadline)
  return NextResponse.json({ status: results.length ? 'processed' : 'idle', results, scheduled })
}
