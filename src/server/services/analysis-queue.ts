import { after } from 'next/server'
import { reportError } from '@/lib/rollbar'
import {
  classifyAnalysisError,
  pickNextQueuedAnalysis,
  processRepositoryAnalysis,
} from '@/server/services/analysis-runner'

const MAX_JOBS_PER_RUN = 12
/** Reserve runtime for persistence and cleanup inside the 300 s route limit. */
export const QUEUE_BUDGET_MS = 240_000

export type QueueResult = { status: string; analysisId: string }

/** Process queued analyses until the queue, job cap, or time budget runs out. */
export async function drainAnalysisQueue(deadline: number): Promise<QueueResult[]> {
  const results: QueueResult[] = []
  while (results.length < MAX_JOBS_PER_RUN && Date.now() < deadline - 60_000) {
    const analysis = await pickNextQueuedAnalysis()
    if (!analysis) break
    try {
      const outcome = await processRepositoryAnalysis(analysis.id, { deadlineMs: deadline })
      if (outcome.status === 'contended') continue
      results.push({ status: outcome.status, analysisId: analysis.id })
    } catch (error) {
      const { code, message } = classifyAnalysisError(error)
      console.error(`[analysis-queue] analysis ${analysis.id} failed (${code}): ${message}`)
      // Only unexpected failures are reported; the rest are explained to the user.
      if (code === 'ANALYSIS_INTERNAL') {
        reportError(error, {
          stage: 'analysis',
          analysisId: analysis.id,
          projectId: analysis.projectId,
          code,
        })
      }
      results.push({ status: 'failed', analysisId: analysis.id })
    }
  }
  return results
}

/**
 * Start queued work as soon as the current response is sent, so users do not
 * wait for the next cron tick. Cron stays the safety net: claims are atomic and
 * the queued row survives if this callback never runs.
 */
export function kickAnalysisQueue(): void {
  try {
    after(async () => {
      try {
        await drainAnalysisQueue(Date.now() + QUEUE_BUDGET_MS)
      } catch (error) {
        reportError(error, { stage: 'analysis-queue-kick' })
      }
    })
  } catch {
    // `after` throws outside a request (scripts, tests); cron picks the row up.
  }
}
