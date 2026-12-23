'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { Section } from '@/components/ui/section'
import { SCAN_CADENCES, type ScanCadence } from '@/lib/workflow'

interface WorkflowCardProps {
  initialEnabled: boolean
  initialCadence: ScanCadence
  nextScanAt: string | null
  lastScheduledScanAt: string | null
  prChecksAvailable: boolean
  initialPrChecks: boolean
  onSaveSchedule: (input: { enabled: boolean; cadence: ScanCadence }) => Promise<void> | void
  onSetPrChecks: (enabled: boolean) => Promise<void> | void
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
  initialPrChecks,
  onSaveSchedule,
  onSetPrChecks,
}: WorkflowCardProps) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [cadence, setCadence] = useState<ScanCadence>(initialCadence)
  const [saving, setSaving] = useState(false)
  const [prChecks, setPrChecks] = useState(initialPrChecks)
  const [switching, setSwitching] = useState(false)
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

  const handlePrChecks = async (next: boolean) => {
    setSwitching(true)
    setError(null)
    setMessage(null)
    try {
      await onSetPrChecks(next)
      setPrChecks(next)
      setMessage(next ? 'Pull request checks are on.' : 'Pull request checks are off.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSwitching(false)
    }
  }

  return (
    <Section title="Automation" description="Scan on a schedule, or check every pull request before it merges.">
      <div className="space-y-5 text-sm">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 font-medium text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
                className="size-4 cursor-pointer accent-primary"
              />
              Scheduled re-scans
            </label>
            <label className="flex items-center gap-1.5 text-muted-foreground">
              <span className="sr-only">How often</span>
              <select
                aria-label="Scan cadence"
                value={cadence}
                disabled={!enabled}
                onChange={(event) => setCadence(event.target.value as ScanCadence)}
                className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground disabled:opacity-50"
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
            >
              {saving ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
              {saving ? 'Saving…' : 'Save schedule'}
            </Button>
          </div>
          <p className="text-muted-foreground">
            Next scan: {enabled ? (nextDay ?? 'set when you save') : 'none, the schedule is off'}
            {lastDay ? `. Last scheduled scan: ${lastDay}` : null}
          </p>
        </div>

        <div className="space-y-1">
          <label className="flex items-center gap-2 font-medium text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={prChecks}
              disabled={switching || (!prChecksAvailable && !prChecks)}
              onChange={(event) => handlePrChecks(event.target.checked)}
              className="size-4 cursor-pointer accent-primary"
            />
            Pull request checks
            {switching ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
          </label>
          <p className="text-muted-foreground">
            {prChecksAvailable
              ? 'Scans each pull request when it is opened or updated, and posts an arbor/code-health status on the commit.'
              : 'Not available yet. Whoever runs this Arbor server needs to set GITHUB_WEBHOOK_SECRET.'}
          </p>
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        {message && <Notice>{message}</Notice>}
      </div>
    </Section>
  )
}
