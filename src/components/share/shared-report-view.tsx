import Link from 'next/link'
import { AlertCircle, AlertTriangle, CheckCircle2, FileCode, Info, ShieldCheck } from 'lucide-react'
import type { SharedReport } from '@/server/services/share-links'
import type { FindingData } from '@/components/dashboard/finding-item'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

interface SharedReportViewProps {
  report: SharedReport
}

type SharedTechStack = {
  framework?: string | null
  languages?: string[]
  packageManager?: string | null
  databases?: string[]
  testing?: string[]
  ui?: string[]
}

const SEVERITY_ICON = {
  critical: AlertCircle,
  warning: AlertTriangle,
  info: Info,
} as const

const SEVERITY_STYLE: Record<string, string> = {
  critical: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  info: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
}

function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10)
}

function scoreRows(report: SharedReport): Array<{ label: string; value: number | null }> {
  return [
    { label: 'Overall', value: report.overallScore },
    { label: 'Architecture', value: report.architectureScore },
    { label: 'Tech Debt', value: report.techDebtScore },
    { label: 'Performance', value: report.performanceScore },
    { label: 'Documentation', value: report.documentationScore },
    { label: 'Security', value: report.securityScore },
    { label: 'Design System', value: report.designSystemScore },
  ]
}

export function SharedReportView({ report }: SharedReportViewProps) {
  const stack = (report.techStack ?? {}) as SharedTechStack
  const metrics = (report.metrics ?? {}) as Record<string, unknown>
  const structure = (report.structure ?? {}) as Record<string, unknown>
  const findings = Array.isArray(report.findings) ? (report.findings as unknown as FindingData[]) : []
  const critical = findings.filter((finding) => finding.severity === 'critical').length
  const warnings = findings.filter((finding) => finding.severity === 'warning').length
  const files =
    typeof metrics.files === 'number'
      ? metrics.files
      : typeof structure.fileCount === 'number'
        ? structure.fileCount
        : 0
  const loc =
    typeof metrics.loc === 'number'
      ? metrics.loc
      : typeof structure.loc === 'number'
        ? structure.loc
        : 0
  const stackItems = [
    stack.framework,
    stack.packageManager,
    ...(stack.languages ?? []),
    ...(stack.databases ?? []),
    ...(stack.testing ?? []),
    ...(stack.ui ?? []),
  ].filter((item): item is string => Boolean(item))

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <header className="space-y-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="gap-1 text-xs">
            <ShieldCheck className="h-3 w-3" />
            Shared read-only report
          </Badge>
          <Badge variant="outline" className="font-mono text-[11px]">
            {report.project.defaultBranch}
          </Badge>
          {report.commitSha && (
            <Badge variant="outline" className="font-mono text-[11px]">
              {report.commitSha.slice(0, 7)}
            </Badge>
          )}
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
          {report.project.name}
        </h1>
        <p className="font-mono text-xs text-muted-foreground">{report.project.repoFullName}</p>
        <p className="text-xs text-muted-foreground">
          Snapshot scanned {formatDate(report.createdAt)}
          {report.durationMs ? ` in ${(report.durationMs / 1000).toFixed(1)}s` : ''}. Derived static
          analysis results only; no source files are stored or shared.
        </p>
      </header>

      <section aria-label="Health scores" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {scoreRows(report).map((row) => (
          <Card key={row.label} className={row.label === 'Overall' ? 'border-primary/40' : undefined}>
            <CardContent className="p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{row.label}</p>
              <p className="mt-1 font-mono text-xl font-semibold text-foreground">
                {row.value != null ? row.value : 'n/a'}
                {row.value != null && <span className="text-xs font-normal text-muted-foreground">/100</span>}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section aria-label="Snapshot summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Files parsed</p>
            <p className="mt-1 font-mono text-sm font-semibold">{files}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Lines of code</p>
            <p className="mt-1 font-mono text-sm font-semibold">{loc.toLocaleString('en-US')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Critical findings</p>
            <p className="mt-1 font-mono text-sm font-semibold">{critical}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Warnings</p>
            <p className="mt-1 font-mono text-sm font-semibold">{warnings}</p>
          </CardContent>
        </Card>
      </section>

      {stackItems.length > 0 && (
        <section aria-label="Detected tech stack" className="flex flex-wrap gap-1.5">
          {stackItems.map((item) => (
            <Badge key={item} variant="outline" className="text-[11px]">
              {item}
            </Badge>
          ))}
        </section>
      )}

      <section aria-label="Findings" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">Findings ({findings.length})</h2>
          <span className="text-[11px] text-muted-foreground">
            Deterministic static checks; not a guarantee of absence of defects
          </span>
        </div>
        {findings.length === 0 ? (
          <Card>
            <CardContent className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              No findings in this snapshot.
            </CardContent>
          </Card>
        ) : (
          <div className="divide-y divide-border/60 rounded-lg border border-border bg-card/40">
            {findings.map((finding, index) => {
              const Icon = SEVERITY_ICON[finding.severity] ?? Info
              return (
                <article key={`${finding.id}-${index}`} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                        SEVERITY_STYLE[finding.severity] ?? SEVERITY_STYLE.info
                      )}
                    >
                      <Icon className="h-3 w-3" aria-hidden="true" />
                      {finding.severity}
                    </span>
                    <h3 className="min-w-0 flex-1 text-sm font-semibold text-foreground">
                      {finding.title}
                    </h3>
                    <span className="rounded-full border border-border/80 bg-muted/60 px-2 py-0.5 text-[10px] capitalize text-muted-foreground">
                      {finding.category.replace(/([A-Z])/g, ' $1')}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{finding.detail}</p>
                  {finding.file && (
                    <p className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background/60 px-2 py-1 font-mono text-[11px] text-muted-foreground">
                      <FileCode className="h-3 w-3" aria-hidden="true" />
                      {finding.file}
                      {finding.line ? `:${finding.line}` : ''}
                    </p>
                  )}
                  {finding.recommendation && (
                    <p className="text-xs leading-relaxed text-label-primary">
                      <span className="font-medium">Recommendation: </span>
                      {finding.recommendation}
                    </p>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-[11px] text-muted-foreground">
        <span>This snapshot is read-only. The report owner can revoke this link at any time.</span>
        <Link href="/" className="font-medium text-primary hover:underline">
          Generated by Arbor
        </Link>
      </footer>
    </main>
  )
}
