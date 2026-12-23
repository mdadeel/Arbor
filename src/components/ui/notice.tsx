import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const TONES = {
  error: 'border-red-500 text-red-700 dark:text-red-300',
  warning: 'border-amber-500 text-foreground',
  info: 'border-border-strong text-muted-foreground',
}

interface NoticeProps {
  tone?: keyof typeof TONES
  action?: ReactNode
  children: ReactNode
}

/** One-line message above the content it concerns. Errors are announced as alerts. */
export function Notice({ tone = 'info', action, children }: NoticeProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 py-1 pl-3 text-sm', TONES[tone])}
    >
      <p className="min-w-0 break-words">{children}</p>
      {action}
    </div>
  )
}
