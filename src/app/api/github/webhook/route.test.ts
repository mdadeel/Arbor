import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  queue: vi.fn(),
  env: { GITHUB_WEBHOOK_SECRET: 'hook-secret' },
}))

vi.mock('@/lib/env', () => ({ env: m.env }))
vi.mock('@/lib/rollbar', () => ({ reportError: vi.fn() }))
vi.mock('@/server/services/pull-request-checks', () => ({ queuePullRequestChecks: m.queue }))

import { POST } from './route'

const payload = JSON.stringify({
  action: 'opened',
  number: 5,
  pull_request: { head: { sha: 'a'.repeat(40), ref: 'feature' }, base: { ref: 'main' } },
  repository: { full_name: 'owner/repo' },
})

function request(body: string, options: { signature?: string | null; event?: string } = {}) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-github-event': options.event ?? 'pull_request',
  }
  if (options.signature !== null) {
    const signature =
      options.signature ?? `sha256=${createHmac('sha256', 'hook-secret').update(body).digest('hex')}`
    headers['x-hub-signature-256'] = signature
  }
  return new Request('https://arbor.example/api/github/webhook', { method: 'POST', headers, body })
}

beforeEach(() => {
  vi.clearAllMocks()
  m.env.GITHUB_WEBHOOK_SECRET = 'hook-secret'
  m.queue.mockResolvedValue({ queued: 1, skipped: 0 })
})

afterEach(() => {
  m.env.GITHUB_WEBHOOK_SECRET = 'hook-secret'
})

describe('POST /api/github/webhook', () => {
  it('returns 503 when no webhook secret is configured', async () => {
    m.env.GITHUB_WEBHOOK_SECRET = ''
    const response = await POST(request(payload))
    expect(response.status).toBe(503)
    expect(m.queue).not.toHaveBeenCalled()
  })

  it('rejects missing or invalid signatures', async () => {
    const missing = await POST(request(payload, { signature: null }))
    expect(missing.status).toBe(401)
    const wrong = await POST(request(payload, { signature: `sha256=${'0'.repeat(64)}` }))
    expect(wrong.status).toBe(401)
    expect(m.queue).not.toHaveBeenCalled()
  })

  it('acknowledges ping events', async () => {
    const response = await POST(request('{"zen":"ok"}', { event: 'ping' }))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, pong: true })
  })

  it('ignores other events and unhandled actions', async () => {
    const push = await POST(request(payload, { event: 'push' }))
    expect(push.status).toBe(200)
    const closed = await POST(request(payload.replace('"opened"', '"closed"')))
    expect(closed.status).toBe(200)
    expect(m.queue).not.toHaveBeenCalled()
  })

  it('queues PR checks for handled pull_request actions', async () => {
    const response = await POST(request(payload))
    expect(response.status).toBe(202)
    expect(await response.json()).toEqual({ ok: true, queued: 1, skipped: 0 })
    expect(m.queue).toHaveBeenCalledWith(expect.objectContaining({ number: 5 }))
  })

  it('returns 400 for invalid JSON or invalid payloads', async () => {
    const invalidJson = await POST(request('{not-json'))
    expect(invalidJson.status).toBe(400)

    m.queue.mockRejectedValueOnce(new Error('Invalid pull_request webhook payload.'))
    const invalidPayload = await POST(request(payload))
    expect(invalidPayload.status).toBe(400)
  })
})
