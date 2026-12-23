import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findFirstMock } = vi.hoisted(() => ({
  findFirstMock: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    analysis: {
      findFirst: findFirstMock,
    },
  },
}))

import { GET } from './route'

function params(id: string) {
  return { params: Promise.resolve({ id }) }
}

describe('GET /api/badge/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns a cacheable SVG badge with the latest completed score', async () => {
    findFirstMock.mockResolvedValueOnce({ overallScore: 88 })

    const res = await GET(new Request('http://localhost:3000/api/badge/proj-1'), params('proj-1'))
    const body = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=300, s-maxage=300, stale-while-revalidate=600'
    )
    expect(body).toContain('<svg')
    expect(body).toContain('>88/100</text>')
    expect(findFirstMock).toHaveBeenCalledWith({
      // Private repositories must never match: badge URLs are public.
      where: { projectId: 'proj-1', status: 'completed', pullRequestNumber: null, project: { repoPrivate: false } },
      orderBy: { createdAt: 'desc' },
      select: { overallScore: true },
    })
  })

  it('returns an uncached n/a badge when the project has no completed analysis', async () => {
    findFirstMock.mockResolvedValueOnce(null)

    const res = await GET(new Request('http://localhost:3000/api/badge/missing'), params('missing'))
    const body = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(body).toContain('>n/a</text>')
  })

  it('returns an uncached n/a badge without leaking database errors', async () => {
    findFirstMock.mockRejectedValueOnce(new Error('ECONNREFUSED postgres://user:secret@10.0.0.5'))

    const res = await GET(new Request('http://localhost:3000/api/badge/proj-1'), params('proj-1'))
    const body = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(body).toContain('>n/a</text>')
    expect(body).not.toContain('secret')
    expect(body).not.toContain('postgres')
  })
})
