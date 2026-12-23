export interface AuditScores {
  overall?: number | null
  architecture?: number | null
  techDebt?: number | null
  performance?: number | null
  documentation?: number | null
  security?: number | null
  designSystem?: number | null
}

/** Scored areas, what each one measures, and the finding category behind it. */
export const SCORE_AREAS = [
  { key: 'security', label: 'Security', category: 'security', hint: 'Credentials, unsafe calls, vulnerable packages and environment docs. Not a full audit.' },
  { key: 'architecture', label: 'Architecture', category: 'structure', hint: 'Entry points, folder shape, file size and import cycles.' },
  { key: 'techDebt', label: 'Tech debt', category: 'techDebt', hint: 'Type escapes, unused exports, import cycles and dependency hints.' },
  { key: 'performance', label: 'Performance', category: 'performance', hint: 'Client component ratio and image sources only. Not a runtime trace.' },
  { key: 'documentation', label: 'Documentation', category: 'documentation', hint: 'README depth, comment ratio and JSDoc density.' },
  { key: 'designSystem', label: 'Design system', category: 'designSystem', hint: 'Design tokens, component variants and hardcoded colors.' },
] as const

export interface Verdict {
  title: string
  detail: string
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The one-sentence answer at the top of a report. */
export function reportVerdict(scores: AuditScores, critical: number, warnings: number): Verdict {
  const { overall } = scores
  const weakest = SCORE_AREAS.map(({ key, label }) => ({ label, score: scores[key] }))
    .filter((area): area is { label: typeof area.label; score: number } => area.score != null)
    .sort((a, b) => a.score - b.score)[0]
  const weakestText =
    weakest && weakest.score < 80 ? `The weakest area is ${weakest.label.toLowerCase()} at ${weakest.score}.` : ''
  const warningText = warnings > 0 ? `${plural(warnings, 'warning')} to review.` : ''
  const join = (...parts: string[]) => parts.filter(Boolean).join(' ')

  if (critical > 0) {
    return {
      title: `${plural(critical, 'critical finding')} to fix first`,
      detail: join(`The grade cannot rise above C until ${critical === 1 ? 'it is' : 'they are'} closed.`, weakestText),
    }
  }
  if (overall == null) return { title: 'Not enough code to score', detail: join('Arbor found too little it could measure.', warningText) }
  if (overall >= 80) return { title: 'In good shape', detail: join('No critical findings.', warningText, weakestText) }
  if (overall >= 60) return { title: 'Some areas need work', detail: join('No critical findings.', warningText, weakestText) }
  return { title: 'Needs attention', detail: join('No critical findings.', weakestText, warningText) }
}
