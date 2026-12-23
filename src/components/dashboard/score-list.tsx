import { ChevronRight } from 'lucide-react'
import { getScoreColor } from '@/components/dashboard/score-badge'
import type { ScoreDelta } from '@/lib/analysis-diff'
import { SCORE_AREAS, type AuditScores } from '@/lib/report-verdict'
import { cn } from '@/lib/utils'

/** Why an area has no number. */
const NOT_MEASURED: Partial<Record<keyof AuditScores, string>> = {
  techDebt: 'No source files could be parsed',
  performance: 'No React components or images found',
  designSystem: 'No component folders found',
}

export function Delta({ value, className }: { value: number | null | undefined; className?: string }) {
  if (!value) return null
  return (
    <span className={cn('tabular-nums', value > 0 ? 'text-primary' : 'text-red-600 dark:text-red-400', className)}>
      {value > 0 ? `+${value}` : value}
      <span className="sr-only"> since the previous scan</span>
    </span>
  )
}

interface ScoreListProps {
  scores: AuditScores
  deltas?: readonly ScoreDelta[]
  /** Open findings per finding category; an area with none is not clickable. */
  findingCounts?: Record<string, number>
  criticalSecurityCount?: number
  onOpenArea?: (category: string) => void
}

export function ScoreList({ scores, deltas = [], findingCounts = {}, criticalSecurityCount = 0, onOpenArea }: ScoreListProps) {
  return (
    <ul className="divide-y divide-border/70">
      {SCORE_AREAS.map(({ key, label, category, hint }, index) => {
        const value = scores[key]
        const count = findingCounts[category] ?? 0
        const row = (
          <>
            <span className="w-32 shrink-0 text-left text-foreground">{label}</span>
            {value == null ? (
              <span className="flex-1 truncate text-left text-muted-foreground">{NOT_MEASURED[key] ?? 'Not measured'}</span>
            ) : (
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span
                  className={cn('meter-grow block h-full rounded-full', getScoreColor(value).bar)}
                  style={{ width: `${Math.min(100, Math.max(0, value))}%`, animationDelay: `${index * 50}ms` }}
                />
              </span>
            )}
            <span className="w-8 shrink-0 text-right font-medium tabular-nums text-foreground">{value ?? '—'}</span>
            <span className="w-9 shrink-0 text-right text-xs">
              <Delta value={deltas.find((delta) => delta.key === key)?.delta} />
            </span>
            <span className="hidden w-24 shrink-0 text-right text-xs text-muted-foreground sm:block">
              {key === 'security' && criticalSecurityCount > 0 ? (
                <span className="text-red-600 dark:text-red-400">{criticalSecurityCount} critical</span>
              ) : count > 0 ? (
                `${count} ${count === 1 ? 'finding' : 'findings'}`
              ) : null}
            </span>
          </>
        )
        return (
          <li key={key} title={hint}>
            {count > 0 && onOpenArea ? (
              <button
                type="button"
                onClick={() => onOpenArea(category)}
                className="group flex w-full items-center gap-3 rounded-sm py-2.5 text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {row}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
              </button>
            ) : (
              <div className="flex items-center gap-3 py-2.5 text-sm">
                {row}
                {onOpenArea && <span className="size-4 shrink-0" />}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
