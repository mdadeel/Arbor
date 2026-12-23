'use client'

import { Loader2, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'

interface AnalysisFirstRunProps {
  defaultBranch: string
  repoPrivate: boolean
  onStartAnalysis: () => void
  isStarting: boolean
  startError?: string | null
}

const CHECKS = [
  ['Security', 'Committed secrets, unsafe calls and packages with known vulnerabilities.'],
  ['Structure', 'Which folders import which, import cycles and oversized files.'],
  ['Hotspots', 'Complex files that change often, from recent git history.'],
  ['Cleanup', 'Unused exports, loose types, leftover logs and hardcoded colors.'],
]

export function AnalysisFirstRun({ defaultBranch, repoPrivate, onStartAnalysis, isStarting, startError }: AnalysisFirstRunProps) {
  return (
    <section className="grid gap-8 border-y border-border py-8 lg:grid-cols-2 lg:gap-14">
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Run the first scan</h2>
        <p className="max-w-md leading-relaxed text-muted-foreground">
          Arbor copies the {defaultBranch} branch, reads the code without running it, then deletes the copy.
          {repoPrivate && ' It uses your connected GitHub account to reach this private repository.'}
        </p>
        <Button onClick={onStartAnalysis} disabled={isStarting}>
          {isStarting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Play aria-hidden="true" />}
          {isStarting ? 'Starting scan…' : 'Start scan'}
        </Button>
        {startError && <Notice tone="error">The scan did not start. {startError}</Notice>}
      </div>
      <dl className="divide-y divide-border/70 text-sm">
        {CHECKS.map(([name, detail]) => (
          <div key={name} className="flex gap-6 py-2.5">
            <dt className="w-20 shrink-0 font-medium text-foreground">{name}</dt>
            <dd className="text-muted-foreground">{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
