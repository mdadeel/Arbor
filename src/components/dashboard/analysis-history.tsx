'use client'

import { Button } from '@/components/ui/button'
import { LocalTime } from '@/components/ui/local-time'
import { Section } from '@/components/ui/section'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ScoreBadge } from '@/components/dashboard/score-badge'
import { ScoreTrend } from '@/components/dashboard/score-trend'
import { StatusBadge } from '@/components/dashboard/status-badge'

export type HistoryRun = {
  id: string
  status: string
  createdAt: string | Date
  completedAt?: string | Date | null
  branch: string
  commitSha: string | null
  overallScore: number | null
  durationMs: number | null
  errorMessage: string | null
}

interface AnalysisHistoryProps {
  analyses: HistoryRun[]
  totalCount?: number
  selectedAnalysisId?: string | null
  onSelectAnalysis?: (analysisId: string) => void
}

export function AnalysisHistory({ analyses, totalCount, selectedAnalysisId, onSelectAnalysis }: AnalysisHistoryProps) {
  const trend = analyses
    .flatMap(({ id, status, overallScore, createdAt }) =>
      status === 'completed' && overallScore != null ? [{ id, score: overallScore, createdAt }] : []
    )
    .reverse()
  const hidden = (totalCount ?? analyses.length) - analyses.length

  return (
    <div className="space-y-10">
      {trend.length > 1 && (
        <Section title="Overall score over time" description="One point per scan. Select one to open its report.">
          <ScoreTrend points={trend} selectedId={selectedAnalysisId} onSelect={onSelectAnalysis} />
        </Section>
      )}
      <Section title="Scans" description={hidden > 0 ? `The latest ${analyses.length}. ${hidden} older ones are not listed.` : undefined}>
        {analyses.length === 0 ? (
          <p className="text-sm text-muted-foreground">No scans yet.</p>
        ) : (
          <Table>
            <caption className="sr-only">Scans with their score, commit and duration</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Started</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="hidden sm:table-cell">Commit</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Duration</TableHead>
                <TableHead>
                  <span className="sr-only">Report</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {analyses.map((run) => {
                const selected = selectedAnalysisId === run.id
                return (
                  <TableRow key={run.id} data-state={selected ? 'selected' : undefined}>
                    <TableCell className="whitespace-nowrap">
                      <LocalTime value={run.createdAt} ago />
                    </TableCell>
                    <TableCell>
                      {run.status === 'completed' ? <ScoreBadge score={run.overallScore} /> : <StatusBadge status={run.status} />}
                      {run.errorMessage && (
                        <p className="line-clamp-2 max-w-md text-xs text-muted-foreground" title={run.errorMessage}>
                          {/* Drops the runner's machine code, such as "GITHUB_AUTH: ". */}
                          {run.errorMessage.replace(/^[A-Z_]+: /, '')}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {run.branch}{' '}
                      {run.commitSha && <span className="font-mono text-xs text-muted-foreground">{run.commitSha.slice(0, 7)}</span>}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">
                      {run.durationMs != null ? `${Math.round(run.durationMs / 1000)} s` : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      {selected ? (
                        <span className="px-3.5 text-xs text-muted-foreground">Open now</span>
                      ) : (
                        run.status === 'completed' &&
                        onSelectAnalysis && (
                          <Button variant="ghost" size="sm" onClick={() => onSelectAnalysis(run.id)}>
                            Open report
                          </Button>
                        )
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Section>
    </div>
  )
}
