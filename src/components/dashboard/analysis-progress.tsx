'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { Disclosure } from '@/components/ui/section'
import { getScanProgress, SCAN_STEPS } from '@/lib/scan-progress'
import { cn } from '@/lib/utils'
import { analysisAgeMs, formatAnalysisWait, QUEUED_WARNING_MS } from '@/lib/analysis-status'

export type RunningAnalysisStatus = 'queued' | 'cloning' | 'analyzing'

export function isAnalysisRunning(status: string | null | undefined): status is RunningAnalysisStatus {
  return status === 'queued' || status === 'cloning' || status === 'analyzing'
}

type AnalysisProgressProps = {
  status: string
  createdAt?: string | Date
  startedAt?: string | Date | null
  analysisId?: string
  branch?: string
  commitSha?: string | null
  errorMessage?: string | null
  /** `Analysis.metrics`, which holds the running step until the report is saved. */
  metrics?: unknown
  /** How long the last completed scan took, as a hint for this one. */
  previousDurationMs?: number | null
  /** An earlier report is shown under this panel. */
  hasPreviousReport?: boolean
}

export function AnalysisProgress({
  status,
  createdAt,
  startedAt,
  analysisId,
  branch,
  commitSha,
  errorMessage,
  metrics,
  previousDurationMs,
  hasPreviousReport,
}: AnalysisProgressProps) {
  // Start without a browser clock to avoid server/client hydration differences.
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(interval)
  }, [])

  if (!isAnalysisRunning(status)) return null
  const queued = status === 'queued'
  const age = now === null ? null : analysisAgeMs(queued ? createdAt : (startedAt ?? createdAt), now)
  const warning = queued && age !== null && age >= QUEUED_WARNING_MS
  const progress = getScanProgress(status, metrics)
  const title = queued ? (warning ? 'Your scan is still waiting' : 'Waiting to start') : 'Analysis in progress'
  const stages = ['Queued', ...SCAN_STEPS.map((step) => step.label)]
  const currentIndex = progress.index + 1

  return (
    <section aria-label="Scan progress" className="space-y-4 border-y border-border py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        {/* Only the step is announced; the clock beside it would be read out every second. */}
        <div role="status">
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            {warning && <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />}
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {warning
              ? 'This is longer than usual. The scheduled processor may be busy or stopped. Your request is saved and starts on its own.'
              : progress.detail}
          </p>
        </div>
        {age !== null && (
          <p className="text-sm tabular-nums text-muted-foreground">
            {queued ? `Waiting for ${formatAnalysisWait(age)}.` : `Running for ${formatAnalysisWait(age)}.`}
            {!queued && previousDurationMs ? ` The last scan took ${formatAnalysisWait(previousDurationMs)}.` : ''}
          </p>
        )}
      </div>

      <div
        role="progressbar"
        aria-label="Scan steps finished"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-valuetext={`Step ${currentIndex + 1} of ${stages.length}, ${stages[currentIndex]}`}
      >
        <ol className="grid grid-cols-7 gap-1.5" aria-label="Scan steps">
          {stages.map((label, index) => {
            const done = index < currentIndex
            const current = index === currentIndex
            return (
              <li key={label} aria-current={current ? 'step' : undefined} className="min-w-0">
                <span
                  className={cn(
                    'relative block h-1 overflow-hidden rounded-full transition-colors duration-500',
                    done ? 'bg-primary' : current && warning ? 'bg-amber-500' : current ? 'bg-primary/25' : 'bg-muted'
                  )}
                >
                  {current && !warning && (
                    <span className="step-sweep absolute inset-y-0 left-0 w-2/5 rounded-full bg-primary" aria-hidden="true" />
                  )}
                </span>
                <span
                  className={cn(
                    'mt-2 items-center gap-1 text-xs',
                    current ? 'flex whitespace-nowrap font-medium text-foreground sm:whitespace-normal' : 'hidden text-muted-foreground sm:flex',
                    current && index > 3 && 'justify-end sm:justify-start'
                  )}
                >
                  {done && <Check className="size-3 shrink-0 text-primary" aria-label="Done" />}
                  {label}
                </span>
              </li>
            )
          })}
        </ol>
      </div>

      <p className="text-sm text-muted-foreground">
        You can leave this page. {hasPreviousReport ? 'The report below is from the last completed scan until this one finishes.' : 'The report opens here when the scan finishes.'}
      </p>

      {errorMessage && (
        <p className="break-words text-sm text-amber-700 dark:text-amber-400">Last note from the scanner: {errorMessage}</p>
      )}

      {analysisId && (
        <Disclosure title="Scan details">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm text-muted-foreground">
            <dt>Scan ID</dt>
            <dd className="break-all font-mono text-xs leading-5 text-foreground">{analysisId}</dd>
            {branch && (
              <>
                <dt>Branch</dt>
                <dd className="break-all text-foreground">{branch}</dd>
              </>
            )}
            {commitSha && (
              <>
                <dt>Commit</dt>
                <dd className="break-all font-mono text-xs leading-5 text-foreground">{commitSha}</dd>
              </>
            )}
          </dl>
        </Disclosure>
      )}
    </section>
  )
}
