import { beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({
  projectFindMany: vi.fn(),
  projectUpdateMany: vi.fn(),
  analysisFindFirst: vi.fn(),
  analysisCreate: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: {
      findMany: hoisted.projectFindMany,
      updateMany: hoisted.projectUpdateMany,
    },
    analysis: {
      findFirst: hoisted.analysisFindFirst,
      create: hoisted.analysisCreate,
    },
  },
}))

import { runDueScheduledScans } from './scheduled-scans'

const now = new Date('2026-12-20T10:00:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  hoisted.projectUpdateMany.mockResolvedValue({ count: 1 })
  hoisted.analysisFindFirst.mockResolvedValue(null)
  hoisted.analysisCreate.mockResolvedValue({ id: 'analysis-1' })
})

describe('runDueScheduledScans', () => {
  it('enqueues due projects and advances nextScanAt by cadence', async () => {
    hoisted.projectFindMany.mockResolvedValueOnce([
      { id: 'p1', defaultBranch: 'main', scanCadence: 'daily', nextScanAt: now },
    ])

    const result = await runDueScheduledScans({ now })

    expect(result).toEqual({ queued: 1, skipped: 0 })
    expect(hoisted.projectFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'active', scanEnabled: true, nextScanAt: { lte: now } },
        take: 5,
      })
    )
    expect(hoisted.projectUpdateMany).toHaveBeenCalledWith({
      where: { id: 'p1', scanEnabled: true, nextScanAt: { lte: now } },
      data: {
        nextScanAt: new Date('2026-12-21T10:00:00.000Z'),
        lastScheduledScanAt: now,
      },
    })
    expect(hoisted.analysisCreate).toHaveBeenCalledWith({
      data: { projectId: 'p1', branch: 'main', status: 'queued' },
    })
  })

  it('skips a project that already has a queued or running analysis', async () => {
    hoisted.projectFindMany.mockResolvedValueOnce([
      { id: 'p1', defaultBranch: 'main', scanCadence: 'weekly', nextScanAt: now },
    ])
    hoisted.analysisFindFirst.mockResolvedValueOnce({ id: 'running' })

    const result = await runDueScheduledScans({ now })

    expect(result).toEqual({ queued: 0, skipped: 1 })
    expect(hoisted.analysisCreate).not.toHaveBeenCalled()
    expect(hoisted.projectUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ nextScanAt: new Date('2026-12-27T10:00:00.000Z') }),
      })
    )
  })

  it('does not enqueue when another worker claimed the schedule first', async () => {
    hoisted.projectFindMany.mockResolvedValueOnce([
      { id: 'p1', defaultBranch: 'main', scanCadence: 'daily', nextScanAt: now },
    ])
    hoisted.projectUpdateMany.mockResolvedValueOnce({ count: 0 })

    const result = await runDueScheduledScans({ now })

    expect(result).toEqual({ queued: 0, skipped: 1 })
    expect(hoisted.analysisFindFirst).not.toHaveBeenCalled()
    expect(hoisted.analysisCreate).not.toHaveBeenCalled()
  })

  it('falls back to weekly cadence for unknown stored values', async () => {
    hoisted.projectFindMany.mockResolvedValueOnce([
      { id: 'p1', defaultBranch: 'trunk', scanCadence: 'hourly', nextScanAt: now },
    ])

    await runDueScheduledScans({ now })

    expect(hoisted.projectUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ nextScanAt: new Date('2026-12-27T10:00:00.000Z') }),
      })
    )
  })
})
