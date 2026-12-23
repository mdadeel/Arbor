import { NextResponse } from 'next/server'
import { env } from '@/lib/env'
import { verifyGitHubSignature } from '@/lib/github-webhook'
import { reportError } from '@/lib/rollbar'
import { kickAnalysisQueue } from '@/server/services/analysis-queue'
import {
  queuePullRequestChecks,
  type PullRequestWebhookPayload,
} from '@/server/services/pull-request-checks'

// Queued PR checks are processed after the response (see analysis-queue.ts).
export const maxDuration = 300
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 1024 * 1024
const HANDLED_ACTIONS = new Set(['opened', 'synchronize', 'reopened'])

/**
 * GitHub pull_request webhook. Verifies the HMAC signature over the raw body,
 * queues one analysis per matching project, and never blocks the delivery on
 * downstream failures beyond a best-effort pending commit status.
 */
export async function POST(request: Request) {
  if (!env.GITHUB_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 })
  }

  const declaredLength = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
  }
  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
  }

  if (!verifyGitHubSignature(env.GITHUB_WEBHOOK_SECRET, body, request.headers.get('x-hub-signature-256'))) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const event = request.headers.get('x-github-event')
  if (event === 'ping') {
    return NextResponse.json({ ok: true, pong: true })
  }
  if (event !== 'pull_request') {
    return NextResponse.json({ ok: true, ignored: true })
  }

  let payload: PullRequestWebhookPayload
  try {
    payload = JSON.parse(body) as PullRequestWebhookPayload
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }
  if (!payload || typeof payload !== 'object' || !HANDLED_ACTIONS.has(String(payload.action))) {
    return NextResponse.json({ ok: true, ignored: true })
  }

  try {
    const result = await queuePullRequestChecks(payload)
    if (result.queued > 0) kickAnalysisQueue()
    return NextResponse.json({ ok: true, ...result }, { status: 202 })
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Invalid pull_request')) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    reportError(error, { stage: 'github-webhook' })
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
