import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const PROBE_TIMEOUT_MS = 2_500

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Health check timed out')), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function checkDatabase(): Promise<'ok' | 'error'> {
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`, PROBE_TIMEOUT_MS)
    return 'ok'
  } catch {
    return 'error'
  }
}

export async function GET(req: NextRequest) {
  const probe = req.nextUrl.searchParams.get('probe')
  if (probe === 'liveness') {
    return NextResponse.json(
      {
        status: 'ok',
        service: 'arbor',
        mode: 'liveness',
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    )
  }

  const database = await checkDatabase()
  const healthy = database === 'ok'

  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      service: 'arbor',
      checks: { database },
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    }
  )
}
