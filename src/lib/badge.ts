const LABEL_WIDTH = 52
const TOTAL_WIDTH = 128
const HEIGHT = 20

const COLOR_HEALTHY = '#2da44e'
const COLOR_WARNING = '#bf8700'
const COLOR_CRITICAL = '#cf222e'
const COLOR_NEUTRAL = '#6e7781'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function normalizeScore(score: number | null): number | null {
  if (score == null || !Number.isFinite(score)) return null
  return Math.max(0, Math.min(100, Math.round(score)))
}

function colorForScore(score: number | null): string {
  if (score == null) return COLOR_NEUTRAL
  if (score >= 80) return COLOR_HEALTHY
  if (score >= 60) return COLOR_WARNING
  return COLOR_CRITICAL
}

/**
 * Renders a self-contained shields-style SVG badge (no scripts, fonts, or
 * external requests). Missing scores render a neutral `n/a` badge.
 */
export function renderScoreBadgeSvg(score: number | null): string {
  const value = normalizeScore(score)
  const valueText = value == null ? 'n/a' : `${value}/100`
  const accessibleLabel = value == null ? 'Arbor score: not available' : `Arbor score: ${valueText}`
  const label = escapeXml(accessibleLabel)
  const fill = colorForScore(value)
  const valueX = LABEL_WIDTH + (TOTAL_WIDTH - LABEL_WIDTH) / 2
  const font = "Verdana,Geneva,DejaVu Sans,sans-serif"

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${TOTAL_WIDTH}" height="${HEIGHT}" viewBox="0 0 ${TOTAL_WIDTH} ${HEIGHT}" role="img" aria-label="${label}">`,
    `<title>${label}</title>`,
    `<clipPath id="arbor-badge-clip"><rect width="${TOTAL_WIDTH}" height="${HEIGHT}" rx="3" fill="#fff"/></clipPath>`,
    `<g clip-path="url(#arbor-badge-clip)">`,
    `<rect width="${LABEL_WIDTH}" height="${HEIGHT}" fill="#24292f"/>`,
    `<rect x="${LABEL_WIDTH}" width="${TOTAL_WIDTH - LABEL_WIDTH}" height="${HEIGHT}" fill="${fill}"/>`,
    `<text x="${LABEL_WIDTH / 2}" y="14" fill="#fff" font-family="${font}" font-size="11" text-anchor="middle">Arbor</text>`,
    `<text x="${valueX}" y="14" fill="#fff" font-family="${font}" font-size="11" font-weight="bold" text-anchor="middle">${escapeXml(valueText)}</text>`,
    `</g>`,
    `</svg>`,
  ].join('')
}
