import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SectionProps {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
  children?: ReactNode
}

/** A titled block separated by space, not a box. */
export function Section({ title, description, action, className, children }: SectionProps) {
  return (
    <section className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

interface DisclosureProps {
  title: ReactNode
  /** Shown beside the title while closed or open, so the reader can decide whether to open it. */
  summary?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}

/** Secondary detail that stays out of the way until asked for. */
export function Disclosure({ title, summary, defaultOpen, children }: DisclosureProps) {
  return (
    <details className="group/disclosure border-t border-border" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-2 py-3 text-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open/disclosure:rotate-90 motion-reduce:transition-none"
          aria-hidden="true"
        />
        <span className="font-medium text-foreground">{title}</span>
        {summary && <span className="min-w-0 truncate text-muted-foreground">{summary}</span>}
      </summary>
      <div className="pb-5 pl-6">{children}</div>
    </details>
  )
}
