'use client'

import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { AnalysisDiff, DiffFinding } from '@/lib/analysis-diff'

function location(finding: DiffFinding): string {
  if (!finding.file) return 'project-wide'
  return finding.line ? `${finding.file}:${finding.line}` : finding.file
}

function FindingLine({ finding }: { finding: DiffFinding }) {
  return (
    <li className="flex items-start justify-between gap-3 py-1.5">
      <span className="min-w-0 text-xs text-foreground">{finding.title ?? finding.id}</span>
      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{location(finding)}</span>
    </li>
  )
}

export function AnalysisDiffCard({ diff }: { diff: AnalysisDiff | null }) {
  if (!diff) return null
  const changedScores = diff.scores.filter((score) => score.delta != null)

  return (
    <Card className="border-border">
      <CardHeader className="py-3 px-4 border-b border-border/80">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Changes since previous scan
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 space-y-4 text-xs">
        {changedScores.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {changedScores.map((score) => (
              <span
                key={score.key}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background/50 px-2 py-1 font-mono text-[11px]"
              >
                <span className="font-sans text-muted-foreground">{score.label}</span>
                <span className="text-foreground">
                  {score.previous} → {score.current}
                </span>
                <span
                  className={cn(
                    'inline-flex items-center gap-0.5 font-semibold',
                    (score.delta ?? 0) > 0
                      ? 'text-emerald-400'
                      : (score.delta ?? 0) < 0
                        ? 'text-red-400'
                        : 'text-muted-foreground'
                  )}
                >
                  {(score.delta ?? 0) > 0 ? (
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  ) : (score.delta ?? 0) < 0 ? (
                    <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  )}
                  {score.delta != null && score.delta > 0 ? `+${score.delta}` : score.delta}
                </span>
              </span>
            ))}
          </div>
        )}

        {diff.newFindings.length === 0 && diff.resolvedFindings.length === 0 ? (
          <p className="text-muted-foreground">
            No finding changes since the previous scan ({diff.unchangedCount} unchanged).
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <p className="font-medium text-foreground">New findings ({diff.newFindings.length})</p>
              {diff.newFindings.length === 0 ? (
                <p className="mt-1 text-muted-foreground">None.</p>
              ) : (
                <ul className="mt-1 divide-y divide-border/50">
                  {diff.newFindings.slice(0, 5).map((finding) => (
                    <FindingLine key={`${finding.id}-${finding.file ?? ''}-${finding.line ?? ''}`} finding={finding} />
                  ))}
                </ul>
              )}
              {diff.newFindings.length > 5 && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  +{diff.newFindings.length - 5} more in the Findings tab.
                </p>
              )}
            </div>
            <div>
              <p className="font-medium text-foreground">Resolved findings ({diff.resolvedFindings.length})</p>
              {diff.resolvedFindings.length === 0 ? (
                <p className="mt-1 text-muted-foreground">None.</p>
              ) : (
                <ul className="mt-1 divide-y divide-border/50">
                  {diff.resolvedFindings.slice(0, 5).map((finding) => (
                    <FindingLine key={`${finding.id}-${finding.file ?? ''}-${finding.line ?? ''}`} finding={finding} />
                  ))}
                </ul>
              )}
              {diff.resolvedFindings.length > 5 && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  +{diff.resolvedFindings.length - 5} more resolved.
                </p>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
