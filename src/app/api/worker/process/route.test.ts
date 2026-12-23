import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  analysis: { updateMany: vi.fn(), findFirst: vi.fn() },
  pickNext: vi.fn(),
  process: vi.fn(),
  scheduled: vi.fn(),
}))

vi.mock('@/lib/env', () => ({ env: { CRON_SECRET: 'cron-test' } }))
vi.mock('@/lib/prisma', () => ({ prisma: { analysis: m.analysis } }))
vi.mock('@/lib/rollbar', () => ({ reportError: vi.fn() }))
vi.mock('@/server/services/analysis-runner', () => ({
  classifyAnalysisError: (error: unknown) => ({
    code: 'ANALYSIS_INTERNAL',
    message: error instanceof Error ? error.message : 'unknown',
  }),
  pickNextQueuedAnalysis: m.pickNext,
  processRepositoryAnalysis: m.process,
}))
vi.mock('@/server/services/scheduled-scans', () => ({
  runDueScheduledScans: m.scheduled,
}))

import { GET } from './route'

const request = () =>
  new Request('https://arbor.example/api/worker/process', {
    headers: { Authorization: 'Bearer cron-test' },
  })

describe('GET /api/worker/process', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.analysis.updateMany.mockResolvedValue({ count: 0 })
    m.pickNext.mockResolvedValue(null)
    m.scheduled.mockResolvedValue({ queued: 0, skipped: 0 })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('rejects unauthenticated calls before touching jobs', async () => {
    const response = await GET(new Request('https://arbor.example/api/worker/process'))

    expect(response.status).toBe(401)
    expect(m.analysis.updateMany).not.toHaveBeenCalled()
    expect(m.pickNext).not.toHaveBeenCalled()
  })

  it('returns idle when no queued analyses exist', async () => {
    const response = await GET(request())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      status: 'idle',
      results: [],
      scheduled: { queued: 0, skipped: 0 },
    })
    expect(m.analysis.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: { in: ['cloning', 'analyzing'] },
          startedAt: { lt: expect.any(Date) },
        },
        data: expect.objectContaining({ status: 'failed' }),
      })
    )
  })

  it('processes queued analyses up to the per-invocation job cap', async () => {
    m.pickNext.mockResolvedValue({ id: 'repo' })
    m.process.mockResolvedValue({ status: 'completed', analysisId: 'repo', durationMs: 10 })

    const response = await GET(request())
    const body = await response.json()

    expect(body.status).toBe('processed')
    expect(body.results).toHaveLength(12)
    expect(m.process).toHaveBeenCalledTimes(12)
  })

  it('continues processing after a failed analysis and reports it', async () => {
    m.pickNext
      .mockResolvedValueOnce({ id: 'bad' })
      .mockResolvedValueOnce({ id: 'good' })
      .mockResolvedValueOnce(null)
    m.process
      .mockRejectedValueOnce(new Error('clone failed'))
      .mockResolvedValueOnce({ status: 'completed', analysisId: 'good', durationMs: 10 })

    const response = await GET(request())

    expect((await response.json()).results).toEqual([
      { status: 'failed', analysisId: 'bad' },
      { status: 'completed', analysisId: 'good' },
    ])
  })

  it('skips jobs claimed by another processor', async () => {
    m.pickNext.mockResolvedValueOnce({ id: 'claimed' }).mockResolvedValueOnce(null)
    m.process.mockResolvedValueOnce({ status: 'contended' })

    const response = await GET(request())

    expect(await response.json()).toEqual({
      status: 'idle',
      results: [],
      scheduled: { queued: 0, skipped: 0 },
    })
  })

  it('dispatches due scheduled scans and still processes the queue', async () => {
    m.scheduled.mockResolvedValueOnce({ queued: 2, skipped: 1 })
    m.pickNext.mockResolvedValueOnce({ id: 'scheduled-job' }).mockResolvedValueOnce(null)
    m.process.mockResolvedValueOnce({ status: 'completed', analysisId: 'scheduled-job', durationMs: 10 })

    const response = await GET(request())
    const body = await response.json()

    expect(m.scheduled).toHaveBeenCalledTimes(1)
    expect(body.scheduled).toEqual({ queued: 2, skipped: 1 })
    expect(body.results).toEqual([{ status: 'completed', analysisId: 'scheduled-job' }])
  })

  it('keeps processing the queue when schedule dispatch fails', async () => {
    m.scheduled.mockRejectedValueOnce(new Error('db hiccup'))
    m.pickNext.mockResolvedValueOnce({ id: 'good' }).mockResolvedValueOnce(null)
    m.process.mockResolvedValueOnce({ status: 'completed', analysisId: 'good', durationMs: 10 })

    const response = await GET(request())

    expect(response.status).toBe(200)
    expect((await response.json()).results).toEqual([{ status: 'completed', analysisId: 'good' }])
  })

  it('stops admitting new work near the execution deadline', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-09T12:00:00Z'))
    m.pickNext.mockResolvedValue({ id: 'slow' })
    m.process.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 190_000)
      return { status: 'completed', analysisId: 'slow', durationMs: 190_000 }
    })

    const response = await GET(request())

    expect((await response.json()).results).toHaveLength(1)
    expect(m.pickNext).toHaveBeenCalledTimes(1)
  })
})
