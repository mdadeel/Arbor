import { prisma } from '@/lib/prisma'
import { isScanCadence, nextScanRun, type ScanCadence } from '@/lib/workflow'

const RUNNING_STATUSES = ['queued', 'cloning', 'analyzing'] as const
const DEFAULT_SCHEDULE_BATCH = 5

export interface ScheduledScanResult {
  queued: number
  skipped: number
}

/**
 * Enqueues analyses for projects whose schedule is due. The schedule is
 * advanced with a conditional update before enqueueing, so overlapping worker
 * invocations cannot double-queue the same due window.
 */
export async function runDueScheduledScans(options: { now?: Date; limit?: number } = {}): Promise<ScheduledScanResult> {
  const now = options.now ?? new Date()
  const limit = options.limit ?? DEFAULT_SCHEDULE_BATCH
  const due = await prisma.project.findMany({
    where: { status: 'active', scanEnabled: true, nextScanAt: { lte: now } },
    orderBy: { nextScanAt: 'asc' },
    take: limit,
    select: { id: true, defaultBranch: true, scanCadence: true, nextScanAt: true },
  })

  let queued = 0
  let skipped = 0
  for (const project of due) {
    const cadence: ScanCadence = isScanCadence(project.scanCadence) ? project.scanCadence : 'weekly'
    const claim = await prisma.project.updateMany({
      where: { id: project.id, scanEnabled: true, nextScanAt: { lte: now } },
      data: { nextScanAt: nextScanRun(now, cadence), lastScheduledScanAt: now },
    })
    if (claim.count === 0) {
      skipped++
      continue
    }

    const running = await prisma.analysis.findFirst({
      where: { projectId: project.id, pullRequestNumber: null, status: { in: [...RUNNING_STATUSES] } },
      select: { id: true },
    })
    if (running) {
      skipped++
      continue
    }

    await prisma.analysis.create({
      data: { projectId: project.id, branch: project.defaultBranch, status: 'queued' },
    })
    queued++
  }
  return { queued, skipped }
}
