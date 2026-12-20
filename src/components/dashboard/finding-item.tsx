import { findingDetectionMethod, findingRuleId } from '@/lib/finding-meta'
import type { FindingSuggestion } from '@/lib/ai-schemas'
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  Code2,
  ExternalLink,
  EyeOff,
  FileCode,
  Info,
  Lightbulb,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export type Severity = 'critical' | 'warning' | 'info'

export interface FindingData {
  id: string
  category: string
  severity: Severity
  title: string
  detail: string
  explanation?: string
  impact?: string
  recommendation?: string
  confidence?: 'high' | 'medium' | 'low'
  ruleId?: string
  evidence?: string[]
  file?: string
  line?: number
  count?: number
  paths?: string[]
}

interface FindingItemProps {
  finding: FindingData
  repoUrl?: string
  commitSha?: string | null
  className?: string
  onSuppress?: () => void
  suppressPending?: boolean
  onAiSuggestion?: () => void
  aiSuggestionPending?: boolean
  aiSuggestion?: FindingSuggestion | null
}

const verdictLabels: Record<FindingSuggestion['verdict'], string> = {
  likely_issue: 'Likely issue',
  needs_review: 'Needs review',
  likely_false_positive: 'Likely false positive',
}

const severityStyles: Record<Severity, { label: string; icon: typeof AlertCircle; style: string }> = {
  critical: {
    label: 'Critical',
    icon: AlertCircle,
    style: 'border-red-500/30 bg-red-500/10 text-red-300',
  },
  warning: {
    label: 'Review',
    icon: AlertTriangle,
    style: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
  info: {
    label: 'Suggestion',
    icon: Info,
    style: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  },
}

export function FindingItem({
  finding,
  repoUrl,
  commitSha,
  className,
  onSuppress,
  suppressPending,
  onAiSuggestion,
  aiSuggestionPending,
  aiSuggestion,
}: FindingItemProps) {
  const severity = severityStyles[finding.severity]
  const SeverityIcon = severity.icon
  const cleanRepoUrl = repoUrl?.replace(/\.git\/?$/, '')
  const encodedFile = finding.file?.split('/').map(encodeURIComponent).join('/')
  const githubFileUrl = cleanRepoUrl && encodedFile
    ? `${cleanRepoUrl}/blob/${encodeURIComponent(commitSha || 'main')}/${encodedFile}${finding.line ? `#L${finding.line}` : ''}`
    : null
  const vscodeUrl = finding.file
    ? `vscode://file/${finding.file.split('/').map(encodeURIComponent).join('/')}${finding.line ? `:${finding.line}` : ''}`
    : null
  const hasDetails = Boolean(finding.explanation || finding.impact || finding.recommendation || finding.evidence?.length || finding.paths?.length)
  const detectionMethod = findingDetectionMethod(finding)
  const ruleId = findingRuleId(finding)

  return (
    <article
      className={cn(
        'group space-y-3 p-4 transition-colors hover:bg-muted/20 sm:p-5',
        className
      )}
      aria-label={`${severity.label} finding: ${finding.title}`}
    >
      <div className="flex items-start gap-3">
        <div className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', severity.style)}>
          <SeverityIcon className="h-4 w-4" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="min-w-0 flex-1 text-sm font-semibold leading-snug text-foreground">
              {finding.title}
            </h4>
            <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide', severity.style)}>
              {severity.label}
            </span>
            <span className="rounded-full border border-border/80 bg-muted/60 px-2 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
              {finding.category.replace(/([A-Z])/g, ' $1')}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
            {finding.detail}
          </p>

          {(finding.file || githubFileUrl || vscodeUrl || onSuppress || onAiSuggestion) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {finding.file && (
                <span className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-border/70 bg-background/60 px-2 py-1 font-mono text-[11px] text-muted-foreground">
                  <FileCode className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="max-w-[min(60vw,28rem)] truncate">
                    {finding.file}{finding.line ? `:${finding.line}` : ''}
                  </span>
                </span>
              )}
              {githubFileUrl && (
                <a
                  href={githubFileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-border/70 px-2 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                >
                  View source <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              {vscodeUrl && (
                <a
                  href={vscodeUrl}
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-border/70 px-2 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  Open in VS Code <Code2 className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              {onSuppress && (
                <button
                  type="button"
                  onClick={onSuppress}
                  disabled={suppressPending}
                  title={
                    finding.file
                      ? 'Hide this rule for this file in reports'
                      : 'Hide this rule across the project in reports'
                  }
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-border/70 px-2 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                  {finding.file ? 'Suppress in file' : 'Suppress rule'}
                </button>
              )}
              {onAiSuggestion && (
                <button
                  type="button"
                  onClick={onAiSuggestion}
                  disabled={aiSuggestionPending}
                  title="Ask your configured AI provider for advisory fix guidance (metadata only)"
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 text-[11px] text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  {aiSuggestionPending ? (
                    <Sparkles className="h-3 w-3 animate-pulse" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  {aiSuggestionPending
                    ? 'Asking AI…'
                    : aiSuggestion
                      ? 'Regenerate AI suggestion'
                      : 'AI suggestion'}
                </button>
              )}
            </div>
          )}

          {aiSuggestion && (
            <section
              className="space-y-2 rounded-lg border border-primary/25 bg-primary/[0.04] p-3"
              aria-label="AI suggestion (advisory only)"
            >
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>AI suggestion — advisory only</span>
                <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  {verdictLabels[aiSuggestion.verdict]}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-label-secondary">{aiSuggestion.summary}</p>
              {aiSuggestion.steps.length > 0 && (
                <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-label-primary">
                  {aiSuggestion.steps.map((step, index) => (
                    <li key={`${index}-${step}`}>{step}</li>
                  ))}
                </ol>
              )}
              {aiSuggestion.exampleFix && (
                <pre className="overflow-x-auto rounded-md border border-border/60 bg-background/70 p-2 font-mono text-[11px] leading-relaxed text-label-secondary">
                  {aiSuggestion.exampleFix}
                </pre>
              )}
              {aiSuggestion.caveats.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-label-tertiary">
                  {aiSuggestion.caveats.map((caveat, index) => (
                    <li key={`${index}-${caveat}`}>{caveat}</li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] text-label-tertiary">
            <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2 py-0.5">
              <span className="text-label-tertiary">Detected by</span>
              <span className="font-medium text-label-primary">{detectionMethod}</span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2 py-0.5">
              <span className="text-label-tertiary">Rule</span>
              <span className="max-w-[min(60vw,22rem)] truncate font-mono text-label-primary">{ruleId}</span>
            </span>
          </div>

          {hasDetails && (
            <details className="group/details overflow-hidden rounded-lg border border-border/70 bg-background/35">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-xs font-medium text-label-primary marker:hidden [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-2">
                  <Lightbulb className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Why this matters &amp; what to do
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-label-secondary transition-transform group-open/details:rotate-180" aria-hidden="true" />
              </summary>
              <div className="grid gap-3 border-t border-border/60 px-3 py-3 sm:grid-cols-2">
                {finding.explanation && (
                  <section className="space-y-1">
                    <h5 className="text-[10px] font-semibold uppercase tracking-wider text-label-tertiary">Why flagged</h5>
                    <p className="text-xs leading-relaxed text-label-secondary">{finding.explanation}</p>
                  </section>
                )}
                {finding.impact && (
                  <section className="space-y-1">
                    <h5 className="text-[10px] font-semibold uppercase tracking-wider text-label-tertiary">Potential impact</h5>
                    <p className="text-xs leading-relaxed text-label-secondary">{finding.impact}</p>
                  </section>
                )}
                {finding.recommendation && (
                  <section className="space-y-1 sm:col-span-2">
                    <h5 className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                      <Wrench className="h-3 w-3" aria-hidden="true" /> Suggested next step
                    </h5>
                    <p className="text-xs leading-relaxed text-label-primary">{finding.recommendation}</p>
                  </section>
                )}
                {finding.confidence && (
                  <p className="text-[10px] text-label-tertiary sm:col-span-2">
                    Static-scan confidence: <span className="font-medium capitalize text-label-secondary">{finding.confidence}</span>. Confirm in project context before making changes.
                  </p>
                )}
                {(finding.evidence?.length || finding.paths?.length) && (
                  <section className="space-y-1.5 sm:col-span-2">
                    <h5 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Evidence</h5>
                    <ul className="space-y-1">
                      {[...(finding.evidence ?? []), ...(finding.paths ?? [])].slice(0, 8).map((item, index) => (
                        <li key={`${item}-${index}`} className="break-all rounded bg-muted/45 px-2 py-1 font-mono text-[10px] leading-relaxed text-muted-foreground">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </details>
          )}

          {finding.count != null && !finding.file && (
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              {finding.count.toLocaleString()} occurrence{finding.count === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
