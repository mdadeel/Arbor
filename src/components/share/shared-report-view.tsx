import Link from 'next/link'
import { AlertCircle, AlertTriangle, Info } from 'lucide-react'
import type { FindingData } from '@/components/dashboard/finding-item'
import { ScoreList } from '@/components/dashboard/score-list'
import { Section } from '@/components/ui/section'
import { reportVerdict, type AuditScores } from '@/lib/report-verdict'
import type { SharedReport } from '@/server/services/share-links'

const SEVERITY = {
  critical: { label: 'Critical', icon: AlertCircle, tone: 'text-red-600 dark:text-red-400' },
  warning: { label: 'Warning', icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400' },
  info: { label: 'Suggestion', icon: Info, tone: 'text-muted-foreground' },
}

export function SharedReportView({ report }: { report: SharedReport }) {
  const stack = (report.techStack ?? {}) as Record<string, unknown>
  const metrics = (report.metrics ?? {}) as Record<string, unknown>
  const structure = (report.structure ?? {}) as Record<string, unknown>
  const findings = Array.isArray(report.findings) ? (report.findings as unknown as FindingData[]) : []
  const count = (severity: FindingData['severity']) => findings.filter((finding) => finding.severity === severity).length
  const scores: AuditScores = {
    overall: report.overallScore,
    architecture: report.architectureScore,
    techDebt: report.techDebtScore,
    performance: report.performanceScore,
    documentation: report.documentationScore,
    security: report.securityScore,
    designSystem: report.designSystemScore,
  }
  const verdict = reportVerdict(scores, count('critical'), count('warning'))
  const number = (...values: unknown[]) => values.find((value): value is number => typeof value === 'number') ?? 0
  const facts = [
    ['Repository', report.project.repoFullName],
    ['Branch', `${report.project.defaultBranch}${report.commitSha ? ` at ${report.commitSha.slice(0, 7)}` : ''}`],
    ['Scanned', report.createdAt.toISOString().slice(0, 10)],
    ['Size', `${number(metrics.files, structure.fileCount)} files, ${number(metrics.loc, structure.loc).toLocaleString('en-US')} lines`],
    [
      'Built with',
      [stack.framework, stack.packageManager, stack.languages, stack.databases, stack.testing, stack.ui]
        .flat()
        .filter(Boolean)
        .join(', '),
    ],
  ].filter(([, value]) => value)

  return (
    <main className="mx-auto max-w-4xl space-y-12 px-4 py-10 sm:px-6">
      <header className="space-y-1">
        <p className="text-sm text-muted-foreground">Shared read-only report</p>
        <h1 className="text-2xl font-semibold tracking-tight">{report.project.name}</h1>
      </header>

      <div className="grid gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-12">
        <section aria-label="Verdict" className="space-y-2">
          <h2 className="text-balance text-xl font-semibold tracking-tight">{verdict.title}</h2>
          <p className="leading-relaxed text-muted-foreground">{verdict.detail}</p>
          {scores.overall != null && (
            <p className="pt-2 text-sm text-muted-foreground">
              Overall score <span className="font-medium tabular-nums text-foreground">{scores.overall}</span> of 100
            </p>
          )}
        </section>
        <section aria-label="Scores by area">
          <ScoreList scores={scores} />
        </section>
      </div>

      <Section title={`Findings (${findings.length})`} description="From rule-based checks. They can be wrong and cannot prove that code is safe.">
        {findings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No findings in this scan.</p>
        ) : (
          <ul className="divide-y divide-border/70 border-y border-border/70 text-sm">
            {findings.map((finding, index) => {
              const { label, icon: Icon, tone } = SEVERITY[finding.severity] ?? SEVERITY.info
              return (
                <li key={`${finding.id}-${index}`} className="flex gap-3 py-4">
                  <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-label={label} />
                  <div className="min-w-0 space-y-1 leading-relaxed">
                    <h3 className="font-medium">{finding.title}</h3>
                    {finding.file && (
                      <p className="break-all font-mono text-xs text-muted-foreground">
                        {finding.file}
                        {finding.line ? `:${finding.line}` : ''}
                      </p>
                    )}
                    <p className="max-w-prose text-muted-foreground">{finding.detail}</p>
                    {finding.recommendation && <p className="max-w-prose">{finding.recommendation}</p>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      <Section title="About this scan">
        <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-1 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <footer className="border-t border-border pt-4 text-sm text-muted-foreground">
        No source code is included. The owner can turn off this link at any time. Made with{' '}
        <Link href="/" className="text-foreground underline underline-offset-4 hover:text-primary">
          Arbor
        </Link>
        .
      </footer>
    </main>
  )
}
