'use client'

import { useState } from 'react'
import { Loader2, Workflow } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SCAN_CADENCES, type ScanCadence } from '@/lib/workflow'

interface WorkflowCardProps {
  initialEnabled: boolean
  initialCadence: ScanCadence
  nextScanAt: string | null
  lastScheduledScanAt: string | null
  prChecksAvailable: boolean
  onSaveSchedule: (input: { enabled: boolean; cadence: ScanCadence }) => Promise<void> | void
  onEnablePrChecks: () => Promise<{ created?: boolean } | void> | void
}

function formatDay(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(0, 10)
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Request failed. Please try again.'
}

export function WorkflowCard({
  initialEnabled,
  initialCadence,
  nextScanAt,
  lastScheduledScanAt,
  prChecksAvailable,
  onSaveSchedule,
  onEnablePrChecks,
}: WorkflowCardProps) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [cadence, setCadence] = useState<ScanCadence>(initialCadence)
  const [saving, setSaving] = useState(false)
  const [enabling, setEnabling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const nextDay = formatDay(nextScanAt)
  const lastDay = formatDay(lastScheduledScanAt)

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      await onSaveSchedule({ enabled, cadence })
      setMessage('Schedule saved.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleEnablePrChecks = async () => {
    setEnabling(true)
    setError(null)
    setMessage(null)
    try {
      const result = await onEnablePrChecks()
      setMessage(result && result.created === false ? 'PR checks webhook updated.' : 'PR checks connected.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setEnabling(false)
    }
  }

  return (
    <Card className="border-border">
      <CardHeader className="py-3 px-4 border-b border-border/80">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Workflow className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Automation
        </CardTitle>
        <CardDescription className="text-xs mt-0.5">
          Scheduled re-scans run through the cron worker. PR checks analyze pull request head commits and post a{' '}
          <code className="font-mono">arbor/code-health</code> commit status.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 space-y-4 text-xs">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 font-medium text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
                className="h-3.5 w-3.5 cursor-pointer accent-primary"
              />
              Scheduled re-scans
            </label>
            <label className="flex items-center gap-1.5 text-muted-foreground">
              <span>Cadence</span>
              <select
                aria-label="Scan cadence"
                value={cadence}
                disabled={!enabled}
                onChange={(event) => setCadence(event.target.value as ScanCadence)}
                className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50"
              >
                {SCAN_CADENCES.map((option) => (
                  <option key={option} value={option}>
                    {option === 'daily' ? 'Daily' : 'Weekly'}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="h-7 text-xs cursor-pointer"
            >
              {saving ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
              {saving ? 'Saving…' : 'Save schedule'}
            </Button>
          </div>
          <p className="text-muted-foreground">
            Next scan: {enabled ? (nextDay ?? 'pending save') : 'disabled'}
            {lastDay ? ` · Last scheduled scan: ${lastDay}` : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
          <p className="text-muted-foreground">
            {prChecksAvailable
              ? 'Connect this repository to the Arbor webhook to run PR checks on opened, reopened, and updated pull requests.'
              : 'PR checks need GITHUB_WEBHOOK_SECRET configured on the server before a webhook can be created.'}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={handleEnablePrChecks}
            disabled={!prChecksAvailable || enabling}
            className="h-7 text-xs cursor-pointer shrink-0"
          >
            {enabling ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
            {enabling ? 'Connecting…' : 'Set up PR checks'}
          </Button>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-emerald-700 dark:text-emerald-300">
            {message}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
