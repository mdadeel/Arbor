'use client'

import { Button } from '@/components/ui/button'
import { Disclosure } from '@/components/ui/section'

export interface SuppressionRow {
  id: string
  ruleId: string
  /** Empty string means the rule is suppressed across all files. */
  file: string
  reason?: string | null
}

interface SuppressedFindingsProps {
  suppressions: SuppressionRow[]
  onRestore: (id: string) => void
  pending?: boolean
}

export function SuppressedFindings({ suppressions, onRestore, pending }: SuppressedFindingsProps) {
  if (suppressions.length === 0) return null
  return (
    <Disclosure title="Suppressed findings" summary={String(suppressions.length)}>
      <ul className="divide-y divide-border/60 text-sm">
        {suppressions.map((suppression) => (
          <li key={suppression.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <span className="font-mono text-xs text-foreground">{suppression.ruleId}</span>
              <span className="ml-2 text-muted-foreground">{suppression.file || 'All files'}</span>
              {suppression.reason && (
                <span className="mt-0.5 block text-xs text-muted-foreground">{suppression.reason}</span>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onRestore(suppression.id)}
              disabled={pending}
            >
              Restore
            </Button>
          </li>
        ))}
      </ul>
    </Disclosure>
  )
}
