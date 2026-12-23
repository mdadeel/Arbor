import { prisma } from '@/lib/prisma'
import { renderScoreBadgeSvg } from '@/lib/badge'

export const dynamic = 'force-dynamic'

const SVG_HEADERS = {
  'Content-Type': 'image/svg+xml; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
}

const PUBLIC_CACHE = 'public, max-age=300, s-maxage=300, stale-while-revalidate=600'

/**
 * Public SVG score badge keyed by project id. Exposes only the latest
 * completed overall score of public repositories; private or unknown projects
 * and lookup failures render the same uncached neutral `n/a` badge.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  let score: number | null = null
  let found = false
  try {
    const analysis = await prisma.analysis.findFirst({
      where: { projectId: id, status: 'completed', pullRequestNumber: null, project: { repoPrivate: false } },
      orderBy: { createdAt: 'desc' },
      select: { overallScore: true },
    })
    if (analysis) {
      found = true
      score = typeof analysis.overallScore === 'number' ? analysis.overallScore : null
    }
  } catch {
    found = false
    score = null
  }

  const svg = renderScoreBadgeSvg(score)
  return new Response(svg, {
    status: 200,
    headers: {
      ...SVG_HEADERS,
      'Cache-Control': found && score != null ? PUBLIC_CACHE : 'no-store',
    },
  })
}
