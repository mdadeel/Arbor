import { cn } from '@/lib/utils'

/** Colour appears only below 60, so it always means "look here". */
export function getScoreColor(score?: number | null): { label: string; bar: string } {
  if (score == null) return { label: 'Not analyzed', bar: 'bg-muted-foreground/30' }
  if (score >= 80) return { label: 'Healthy', bar: 'bg-foreground/60' }
  if (score >= 60) return { label: 'Good', bar: 'bg-foreground/60' }
  if (score >= 40) return { label: 'Warning', bar: 'bg-amber-500' }
  return { label: 'Critical', bar: 'bg-red-500' }
}

export function ScoreBadge({ score, className }: { score?: number | null; className?: string }) {
  const { label, bar } = getScoreColor(score)
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-medium tabular-nums', className)} title={label}>
      {score != null && score < 60 && <span className={cn('size-1.5 rounded-full', bar)} aria-hidden="true" />}
      <span className={cn(score == null && 'font-normal text-muted-foreground')}>{score ?? '—'}</span>
    </span>
  )
}
