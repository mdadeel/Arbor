'use client'

import { CopyButton } from '@/components/ui/copy-button'
import { findingDetectionMethod, findingRuleId } from '@/lib/finding-meta'
import type { FindingSuggestion } from '@/lib/ai-schemas'
import {
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  CircleDot,
  Code2,
  ExternalLink,
  EyeOff,
  Info,
  MoreHorizontal,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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

export function SeverityIcon({ severity }: { severity: Severity }) {
  const { label, icon: Icon, text } = severityStyles[severity] ?? severityStyles.info
  return <Icon className={cn('mt-0.5 size-4 shrink-0', text)} aria-label={label} />
}

interface FindingItemProps {
  finding: FindingData
  repoUrl?: string
  commitSha?: string | null
  className?: string
  getFixPrompt?: () => string
  onCreateIssue?: () => void
  createIssuePending?: boolean
  onSuppress?: () => void
  suppressPending?: boolean
  onAiSuggestion?: () => void
  aiSuggestionPending?: boolean
  aiSuggestion?: FindingSuggestion | null
  /** Rough time to fix, shown with the details. */
  effort?: string
  /** How many other findings share this title. */
  similarCount?: number
}

const verdictLabels: Record<FindingSuggestion['verdict'], string> = {
  likely_issue: 'Likely issue',
  needs_review: 'Needs review',
  likely_false_positive: 'Likely false positive',
}

const severityStyles: Record<Severity, { label: string; icon: typeof AlertCircle; text: string }> = {
  critical: { label: 'Critical', icon: AlertCircle, text: 'text-red-600 dark:text-red-400' },
  warning: { label: 'Warning', icon: AlertTriangle, text: 'text-amber-600 dark:text-amber-400' },
  info: { label: 'Suggestion', icon: Info, text: 'text-muted-foreground' },
}

/** One line until opened; the explanation and every action live inside. */
export function FindingItem({
  finding,
  repoUrl,
  commitSha,
  className,
  getFixPrompt,
  onCreateIssue,
  createIssuePending,
  onSuppress,
  suppressPending,
  onAiSuggestion,
  aiSuggestionPending,
  aiSuggestion,
  effort,
  similarCount = 0,
}: FindingItemProps) {
  const severity = severityStyles[finding.severity]
  const cleanRepoUrl = repoUrl?.replace(/\.git\/?$/, '')
  const encodedFile = finding.file?.split('/').map(encodeURIComponent).join('/')
  const githubFileUrl = cleanRepoUrl && encodedFile
    ? `${cleanRepoUrl}/blob/${encodeURIComponent(commitSha || 'main')}/${encodedFile}${finding.line ? `#L${finding.line}` : ''}`
    : null
  // github.dev opens the file in a browser editor; a local editor link would need an absolute path.
  const editorUrl = githubFileUrl?.startsWith('https://github.com/')
    ? githubFileUrl.replace('https://github.com/', 'https://github.dev/')
    : null
  const location = finding.file
    ? `${finding.file}${finding.line ? `:${finding.line}` : ''}`
    : finding.count != null
      ? `${finding.count.toLocaleString('en-US')} ${finding.count === 1 ? 'place' : 'places'}`
      : 'Whole repository'
  const locationText = similarCount > 0 ? `${location} and ${similarCount} more` : location
  const evidence = [...(finding.evidence ?? []), ...(finding.paths ?? [])].filter((item) => item !== location)
  const facts = [
    { label: 'Rule', value: findingRuleId(finding), mono: true },
    { label: 'Category', value: finding.category.replace(/([A-Z])/g, ' $1').toLowerCase() },
    { label: 'Detected by', value: findingDetectionMethod(finding) },
    ...(finding.confidence ? [{ label: 'Confidence', value: finding.confidence }] : []),
    ...(effort ? [{ label: 'Rough effort', value: effort }] : []),
  ]

  return (
    <details className={cn('group/finding', className)} aria-label={`${severity.label} finding: ${finding.title}`}>
      <summary className="flex cursor-pointer list-none items-start gap-3 py-3 text-sm hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <SeverityIcon severity={finding.severity} />
        <span className="flex min-w-0 flex-1 flex-col gap-x-6 gap-y-0.5 md:flex-row md:items-baseline md:justify-between">
          <span className="font-medium text-foreground md:shrink-0">{finding.title}</span>
          <span className={cn('min-w-0 truncate text-muted-foreground', finding.file ? 'font-mono text-xs' : 'text-xs')} title={locationText}>
            {locationText}
          </span>
        </span>
        <ChevronRight
          className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open/finding:rotate-90 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>

      <div className="max-w-3xl space-y-4 pb-5 pl-7 pr-4 text-sm leading-relaxed text-muted-foreground">
        <div className="space-y-2">
          <p>{finding.detail}</p>
          {finding.explanation && <p>{finding.explanation}</p>}
          {finding.impact && <p>{finding.impact}</p>}
        </div>
        {finding.recommendation && (
          <p className="text-foreground">
            <span className="font-medium">How to fix it: </span>
            {finding.recommendation}
          </p>
        )}
        {evidence.length > 0 && (
          <ul className="space-y-0.5 font-mono text-xs" aria-label="Evidence">
            {evidence.slice(0, 8).map((item, index) => (
              <li key={`${item}-${index}`} className="break-all">{item}</li>
            ))}
            {evidence.length > 8 && <li className="font-sans">and {evidence.length - 8} more</li>}
          </ul>
        )}

        {(getFixPrompt || githubFileUrl || onAiSuggestion || onCreateIssue || onSuppress) && (
          <div className="flex flex-wrap items-center gap-2">
            {getFixPrompt && (
              <CopyButton
                getText={getFixPrompt}
                label="Copy AI prompt"
                title="Copies a ready-to-paste fix prompt. Nothing is sent anywhere."
              />
            )}
            {githubFileUrl && (
              <Button asChild variant="ghost" size="sm">
                <a href={githubFileUrl} target="_blank" rel="noreferrer">
                  View source <ExternalLink aria-hidden="true" />
                </a>
              </Button>
            )}
            {onAiSuggestion && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onAiSuggestion}
                disabled={aiSuggestionPending}
                title="Asks your AI provider for advice. Sends the finding, never source code."
              >
                <Sparkles className={cn(aiSuggestionPending && 'motion-safe:animate-pulse')} aria-hidden="true" />
                {aiSuggestionPending ? 'Asking AI…' : aiSuggestion ? 'Regenerate AI suggestion' : 'AI suggestion'}
              </Button>
            )}
            {(editorUrl || onCreateIssue || onSuppress) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${finding.title}`}>
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  {editorUrl && (
                    <DropdownMenuItem asChild className="gap-2">
                      <a href={editorUrl} target="_blank" rel="noreferrer">
                        <Code2 className="size-4 text-muted-foreground" aria-hidden="true" /> Open in web editor
                      </a>
                    </DropdownMenuItem>
                  )}
                  {onCreateIssue && (
                    <DropdownMenuItem onSelect={onCreateIssue} disabled={createIssuePending} className="gap-2">
                      <CircleDot className="size-4 text-muted-foreground" aria-hidden="true" />
                      {createIssuePending ? 'Creating issue…' : 'Create GitHub issue'}
                    </DropdownMenuItem>
                  )}
                  {onSuppress && (
                    <DropdownMenuItem onSelect={onSuppress} disabled={suppressPending} className="gap-2">
                      <EyeOff className="size-4 text-muted-foreground" aria-hidden="true" />
                      {finding.file ? 'Suppress in file' : 'Suppress rule'}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}

        {aiSuggestion && (
          <section
            className="space-y-2 border-l-2 border-primary/50 pl-4"
            aria-label="AI suggestion (advisory only)"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>AI suggestion — advisory only</span>
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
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
              <pre className="overflow-x-auto rounded-md border border-border/60 bg-background/70 p-2 font-mono text-xs leading-relaxed text-label-secondary">
                {aiSuggestion.exampleFix}
              </pre>
            )}
            {aiSuggestion.caveats.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-label-tertiary">
                {aiSuggestion.caveats.map((caveat, index) => (
                  <li key={`${index}-${caveat}`}>{caveat}</li>
                ))}
              </ul>
            )}
          </section>
        )}
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 gap-1.5">
              <dt>{fact.label}</dt>
              <dd className={cn('min-w-0 break-all text-foreground', fact.mono && 'font-mono')}>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </details>
  )
}
