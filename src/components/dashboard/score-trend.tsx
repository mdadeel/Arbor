'use client'

import { LocalTime } from '@/components/ui/local-time'
import { cn } from '@/lib/utils'

export interface TrendPoint {
  id: string
  score: number
  createdAt: string | Date
}

interface ScoreTrendProps {
  /** Oldest first. */
  points: TrendPoint[]
  selectedId?: string | null
  onSelect?: (id: string) => void
}

/** Overall score per completed scan on a fixed 0 to 100 scale. The table under it holds the same numbers. */
export function ScoreTrend({ points, selectedId, onSelect }: ScoreTrendProps) {
  if (points.length < 2) return null
  const x = (index: number) => (index / (points.length - 1)) * 100

  return (
    <figure aria-label="Overall score over time" className="space-y-2">
      <div className="flex gap-3">
        <div className="flex h-36 w-6 flex-col justify-between text-right text-xs leading-none tabular-nums text-muted-foreground" aria-hidden="true">
          <span>100</span>
          <span>50</span>
          <span>0</span>
        </div>
        <div className="relative mr-3 h-36 flex-1 border-y border-border">
          <div className="absolute inset-x-0 top-1/2 border-t border-border/60" />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
            <polyline
              points={points.map((point, index) => `${x(index)},${100 - point.score}`).join(' ')}
              fill="none"
              stroke="hsl(var(--primary))"
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((point, index) => (
            <button
              key={point.id}
              type="button"
              onClick={() => onSelect?.(point.id)}
              aria-label={`Open the report that scored ${point.score}`}
              className="group absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{ left: `${x(index)}%`, top: `${100 - point.score}%` }}
            >
              <span
                className={cn(
                  'size-2.5 rounded-full bg-primary ring-2 ring-background transition-transform group-hover:scale-125',
                  point.id === selectedId && 'size-3 bg-foreground'
                )}
              />
              <span
                className={cn(
                  'pointer-events-none absolute top-full z-10 hidden whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md group-hover:block group-focus-visible:block',
                  index === 0 ? 'left-0' : index === points.length - 1 ? 'right-0' : ''
                )}
              >
                <span className="font-medium tabular-nums">{point.score}</span> on <LocalTime value={point.createdAt} />
              </span>
            </button>
          ))}
        </div>
      </div>
      <figcaption className="ml-9 mr-3 flex justify-between text-xs text-muted-foreground">
        <LocalTime value={points[0].createdAt} dateOnly />
        <LocalTime value={points[points.length - 1].createdAt} dateOnly />
      </figcaption>
    </figure>
  )
}
