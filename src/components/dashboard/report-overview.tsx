'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Disclosure, Section } from '@/components/ui/section'
import { ActionPlan } from '@/components/dashboard/action-plan'
import { FindingItem, type FindingData } from '@/components/dashboard/finding-item'
import { FindingsDiff } from '@/components/dashboard/findings-diff'
import type { AnalysisRow } from '@/components/dashboard/project-report'
import { Delta, ScoreList } from '@/components/dashboard/score-list'
import type { AiActionPlan } from '@/lib/ai-schemas'
import type { AnalysisDiff } from '@/lib/analysis-diff'
import { getGrade } from '@/lib/export-report'
import { groupByTitle } from '@/lib/finding-groups'
import { buildFixPrompt, type PromptContext } from '@/lib/fix-prompt'
import { buildRecommendedActions } from '@/lib/recommended-actions'
import { reportVerdict, type AuditScores } from '@/lib/report-verdict'
import { trpc } from '@/lib/trpc'

const EFFORT = { S: 'Under 2 hours', M: 'Half a day to 2 days', L: '3 days or more' }

export interface ScanCoverage {
  filesIncluded?: number
  discoveredFilesAtLeast?: number
  sourceFiles?: number
  parsedFiles?: number
  skippedLargeFiles?: number
  partial?: boolean
  repoBytes?: number
}

interface ReportOverviewProps {
  slug: string
  repoUrl: string
  report: AnalysisRow
  scores: AuditScores
  findings: FindingData[]
  coverage?: ScanCoverage
  diff: AnalysisDiff | null
  promptContext: PromptContext
  aiConfigured: boolean
  /** Opens the Findings tab, filtered when a category is given. */
  onOpenFindings: (category?: string) => void
}

export function ReportOverview({
  slug,
  repoUrl,
  report,
  scores,
  findings,
  coverage,
  diff,
  promptContext,
  aiConfigured,
  onOpenFindings,
}: ReportOverviewProps) {
  const critical = findings.filter((finding) => finding.severity === 'critical')
  const warnings = findings.filter((finding) => finding.severity === 'warning').length
  const verdict = reportVerdict(scores, critical.length, warnings)
  const findingCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const finding of findings) counts[finding.category] = (counts[finding.category] ?? 0) + 1
    return counts
  }, [findings])

  const priorities = useMemo(
    () => {
      const similar = new Map(groupByTitle(findings).map((group) => [group[0].title, group.length - 1]))
      const seen = new Set<string>()
      return buildRecommendedActions(findings, { dependencyGraph: report.dependencyGraph ?? null, limit: findings.length })
        .flatMap((action) => {
          const finding = findings.find(
            (item) => item.id === action.findingId && (!item.file || action.location.startsWith(item.file))
          )
          // One row per problem: twenty copies of one warning should not crowd out the other four.
          if (!finding || seen.has(finding.title)) return []
          seen.add(finding.title)
          return [{ finding, effort: EFFORT[action.effort], similarCount: similar.get(finding.title) ?? 0 }]
        })
        .slice(0, 5)
    },
    [findings, report.dependencyGraph]
  )

  const [plan, setPlan] = useState<AiActionPlan | null>(null)
  const generatePlan = trpc.ai.reportPlan.useMutation({ onSuccess: (data) => setPlan(data.output) })
  const overallDelta = diff?.scores.find((score) => score.key === 'overall')?.delta

  return (
    <div className="space-y-10">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14">
        <section aria-label="Verdict" className="space-y-4 lg:pt-2">
          <div className="space-y-2">
            <h2 className="text-balance text-2xl font-semibold tracking-tight text-foreground">{verdict.title}</h2>
            <p className="max-w-md leading-relaxed text-muted-foreground">{verdict.detail}</p>
          </div>
          {scores.overall != null && (
            <p className="text-sm text-muted-foreground">
              Overall score <span className="font-medium tabular-nums text-foreground">{scores.overall} of 100</span>, grade{' '}
              <span className="font-medium text-foreground">{getGrade(scores.overall, critical.length)}</span>
              {overallDelta ? (
                <>
                  {' '}
                  (<Delta value={overallDelta} />)
                </>
              ) : null}
            </p>
          )}
        </section>
        <section aria-label="Scores by area">
          <ScoreList
            scores={scores}
            deltas={diff?.scores}
            findingCounts={findingCounts}
            criticalSecurityCount={critical.filter((finding) => finding.category === 'security').length}
            onOpenArea={onOpenFindings}
          />
        </section>
      </div>

      {priorities.length > 0 && (
        <Section
          title="Fix these first"
          description="Ranked by severity, then by how much other code depends on the file."
          action={
            <Button variant="outline" size="sm" onClick={() => onOpenFindings()}>
              See all {findings.length} findings
            </Button>
          }
        >
          <div className="divide-y divide-border/70 border-y border-border/70">
            {priorities.map(({ finding, effort, similarCount }, index) => (
              <FindingItem
                key={`${finding.id}-${index}`}
                finding={finding}
                repoUrl={repoUrl}
                commitSha={promptContext.commitSha}
                effort={effort}
                similarCount={similarCount}
                getFixPrompt={() => buildFixPrompt(promptContext, [finding])}
              />
            ))}
          </div>
        </Section>
      )}

      <div className="border-b border-border">
        {diff && (
          <Disclosure
            title="Changes since the previous scan"
            summary={`${diff.newFindings.length} new, ${diff.resolvedFindings.length} resolved`}
          >
            <FindingsDiff diff={diff} />
          </Disclosure>
        )}
        {aiConfigured && (
          <Disclosure title="AI action plan" summary={plan ? 'Ready' : 'Written by your own AI provider'}>
            <ActionPlan
              plan={plan}
              pending={generatePlan.isPending}
              error={generatePlan.error?.message ?? null}
              onGenerate={() => generatePlan.mutate({ slug, analysisId: report.id })}
            />
          </Disclosure>
        )}
        <Disclosure
          title="About this scan"
          summary={
            coverage?.partial
              ? 'Partial: some files were skipped'
              : coverage
                ? `${coverage.parsedFiles ?? 0} of ${coverage.sourceFiles ?? 0} source files read`
                : 'What the scores mean'
          }
        >
          <AboutScan coverage={coverage} durationMs={report.durationMs} />
        </Disclosure>
      </div>
    </div>
  )
}

function AboutScan({ coverage, durationMs }: { coverage?: ScanCoverage; durationMs: number | null }) {
  const atLimit = (coverage?.discoveredFilesAtLeast ?? 0) > (coverage?.filesIncluded ?? 0)
  const facts = coverage
    ? [
        ['Source files read', `${coverage.parsedFiles ?? 0} of ${coverage.sourceFiles ?? 0}`],
        ['Files in the repository', `${coverage.filesIncluded ?? 0}${atLimit ? ' (file limit reached)' : ''}`],
        ['Large files skipped', String(coverage.skippedLargeFiles ?? 0)],
        ['Size', `${((coverage.repoBytes ?? 0) / (1024 * 1024)).toFixed(1)} MiB`],
      ]
    : []
  if (durationMs) facts.push(['Scan time', `${Math.round(durationMs / 1000)} seconds`])

  return (
    <div className="max-w-2xl space-y-4 text-sm leading-relaxed text-muted-foreground">
      <p>
        Arbor reads the code without running it. Scores are good for tracking one repository over time. They are not a security
        certificate and do not replace tests or review.
        {coverage?.partial && ' This scan skipped some files, so the scores cover only the part it read.'}
      </p>
      <p>
        An area with no score had nothing to measure and is left out of the overall score. A vulnerable package lowers the
        security score, so it can change when a new advisory is published even if your code did not.
      </p>
      {facts.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-1">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
