'use client'

import Link from 'next/link'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LocalTime } from '@/components/ui/local-time'
import { Disclosure } from '@/components/ui/section'
import { getFailureExplanation } from '@/lib/analysis-status'

interface AnalysisFailureViewProps {
  errorMessage: string | null | undefined
  analysisId: string
  branch?: string
  commitSha?: string | null
  failedAt?: string | Date | null
  /** An earlier report is shown under this panel. */
  hasPreviousReport: boolean
  onRetryNewAnalysis: () => void
  isRetrying: boolean
  /** The step the scan stopped on, when the worker recorded it. */
  failedStep?: string | null
}

export function AnalysisFailureView({
  errorMessage,
  analysisId,
  branch,
  commitSha,
  failedAt,
  hasPreviousReport,
  onRetryNewAnalysis,
  isRetrying,
  failedStep,
}: AnalysisFailureViewProps) {
  const explanation = getFailureExplanation(errorMessage)
  const details = [
    ['Scan ID', analysisId],
    ['Branch', branch],
    ['Commit', commitSha],
    ['Message', errorMessage || 'The scanner recorded no message.'],
  ].filter(([, value]) => Boolean(value))

  return (
    <section className="space-y-4 border-y border-border py-5">
      <div className="flex gap-3">
        <AlertCircle className="mt-1 size-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
        <div className="max-w-2xl space-y-1 text-sm leading-relaxed">
          <h2 className="text-base font-semibold text-foreground">The latest scan failed</h2>
          <p className="text-foreground">
            {explanation.summary}
            {failedStep ? ` It stopped at: ${failedStep}.` : ''}
          </p>
          <p className="text-muted-foreground">{explanation.guidance}</p>
          {hasPreviousReport && <p className="text-muted-foreground">The last completed report is still shown below.</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 pl-7">
        <Button size="sm" onClick={onRetryNewAnalysis} disabled={isRetrying}>
          <RefreshCw className={isRetrying ? 'animate-spin' : undefined} aria-hidden="true" />
          {isRetrying ? 'Starting scan…' : 'Scan again'}
        </Button>
        {explanation.actionType === 'settings' && (
          <Button asChild variant="outline" size="sm">
            <Link href="/settings?tab=connections">Manage GitHub accounts</Link>
          </Button>
        )}
      </div>
      <Disclosure title="Error details">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm text-muted-foreground">
          {failedAt && (
            <>
              <dt>Failed</dt>
              <dd className="text-foreground">
                <LocalTime value={failedAt} />
              </dd>
            </>
          )}
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="break-all font-mono text-xs leading-5 text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </Disclosure>
    </section>
  )
}
