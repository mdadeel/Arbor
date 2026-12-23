import { AlertCircle, CheckCircle2, CircleDashed, Clock3, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

const STATUSES: Record<string, { label: string; icon: typeof Clock3; tone?: string }> = {
  queued: { label: 'Queued', icon: Clock3, tone: 'text-amber-600 dark:text-amber-400' },
  cloning: { label: 'Preparing repository', icon: Loader2, tone: 'text-primary animate-spin motion-reduce:animate-none' },
  analyzing: { label: 'Analyzing', icon: Loader2, tone: 'text-primary animate-spin motion-reduce:animate-none' },
  completed: { label: 'Completed', icon: CheckCircle2 },
  failed: { label: 'Failed', icon: AlertCircle, tone: 'text-red-600 dark:text-red-400' },
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { label, icon: Icon, tone } = STATUSES[status] ?? { label: 'Not analyzed', icon: CircleDashed }
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-sm', className)}>
      <Icon className={cn('size-3.5 shrink-0', tone ?? 'text-muted-foreground')} aria-hidden="true" />
      {label}
    </span>
  )
}
