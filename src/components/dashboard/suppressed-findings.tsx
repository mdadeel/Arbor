'use client'

import { EyeOff, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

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
    <details className="rounded-lg border border-border bg-card/40">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
        <EyeOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        Suppressed findings ({suppressions.length})
      </summary>
      <ul className="divide-y divide-border/60 border-t border-border/60">
        {suppressions.map((suppression) => (
          <li key={suppression.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
            <div className="min-w-0">
              <span className="font-mono text-[11px] text-foreground">{suppression.ruleId}</span>
              <span className="ml-2 text-muted-foreground">{suppression.file || 'All files'}</span>
              {suppression.reason && (
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{suppression.reason}</span>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onRestore(suppression.id)}
              disabled={pending}
              className="h-7 gap-1 text-xs"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Restore
            </Button>
          </li>
        ))}
      </ul>
    </details>
  )
}
