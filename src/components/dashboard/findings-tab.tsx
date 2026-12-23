'use client'

import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ChevronRight, CheckCircle2, ExternalLink, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { FindingItem, SeverityIcon, type FindingData, type Severity } from '@/components/dashboard/finding-item'
import { SuppressedFindings, type SuppressionRow } from '@/components/dashboard/suppressed-findings'
import type { FindingSuggestion } from '@/lib/ai-schemas'
import { groupByTitle } from '@/lib/finding-groups'
import { findingRuleId } from '@/lib/finding-meta'
import { buildFixPrompt, MAX_PROMPT_FINDINGS, type PromptContext } from '@/lib/fix-prompt'
import { trpc } from '@/lib/trpc'

/** Fewer than this stay as separate rows. */
const GROUP_FROM = 3

const SEVERITIES: { key: Severity; label: string }[] = [
  { key: 'critical', label: 'Critical' },
  { key: 'warning', label: 'Warnings' },
  { key: 'info', label: 'Suggestions' },
]

interface FindingsTabProps {
  slug: string
  analysisId: string
  repoUrl: string
  findings: FindingData[]
  suppressions: SuppressionRow[]
  promptContext: PromptContext
  aiConfigured: boolean
  /** Refetch the report after a suppression changes what it shows. */
  onReportChanged: () => void | Promise<void>
}

export function FindingsTab({
  slug,
  analysisId,
  repoUrl,
  findings,
  suppressions,
  promptContext,
  aiConfigured,
  onReportChanged,
}: FindingsTabProps) {
  const searchParams = useSearchParams()
  const [severity, setSeverity] = useState<'all' | Severity>('all')
  const [category, setCategory] = useState(searchParams.get('category') ?? 'all')
  const [search, setSearch] = useState('')
  const [suggestions, setSuggestions] = useState<Record<string, FindingSuggestion>>({})

  const suppress = trpc.project.suppressFinding.useMutation({ onSuccess: onReportChanged })
  const restore = trpc.project.unsuppressFinding.useMutation({ onSuccess: onReportChanged })
  const createIssue = trpc.maintain.createIssue.useMutation()
  const suggest = trpc.ai.findingSuggestion.useMutation({
    onSuccess: (data, variables) => setSuggestions((prev) => ({ ...prev, [variables.findingId]: data.output })),
  })
  const error = suppress.error ?? restore.error ?? createIssue.error ?? suggest.error

  const categories = useMemo(() => Array.from(new Set(findings.map((finding) => finding.category))).sort(), [findings])
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return findings.filter((finding) => {
      if (severity !== 'all' && finding.severity !== severity) return false
      if (category !== 'all' && finding.category !== category) return false
      if (!query) return true
      return [finding.title, finding.detail, finding.file, finding.recommendation, findingRuleId(finding)].some((text) =>
        text?.toLowerCase().includes(query)
      )
    })
  }, [findings, severity, category, search])

  const isFiltered = severity !== 'all' || category !== 'all' || search.trim() !== ''
  const clearFilters = () => {
    setSeverity('all')
    setCategory('all')
    setSearch('')
  }
  const countOf = (key: Severity) => findings.filter((finding) => finding.severity === key).length
  const promptCount = Math.min(filtered.length, MAX_PROMPT_FINDINGS)

  const renderFinding = (finding: FindingData, index: number) => (
    <FindingItem
      key={`${finding.id}-${finding.file ?? ''}-${finding.line ?? ''}-${index}`}
      finding={finding}
      repoUrl={repoUrl}
      commitSha={promptContext.commitSha}
      getFixPrompt={() => buildFixPrompt(promptContext, [finding])}
      onCreateIssue={() => createIssue.mutate({ slug, analysisId, findingId: finding.id })}
      createIssuePending={createIssue.isPending && createIssue.variables?.findingId === finding.id}
      onSuppress={() => suppress.mutate({ slug, ruleId: findingRuleId(finding), file: finding.file })}
      suppressPending={suppress.isPending}
      onAiSuggestion={
        aiConfigured ? () => suggest.mutate({ slug, analysisId, findingId: finding.id }) : undefined
      }
      aiSuggestionPending={suggest.isPending && suggest.variables?.findingId === finding.id}
      aiSuggestion={suggestions[finding.id] ?? null}
    />
  )

  return (
    <div className="space-y-6">
      {error && <Notice tone="error">{error.message}</Notice>}
      {createIssue.data && (
        <Notice>
          Created{' '}
          <a href={createIssue.data.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            issue #{createIssue.data.number} <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </Notice>
      )}

      {findings.length === 0 ? (
          <div className="space-y-2 py-12 text-center text-sm text-muted-foreground">
            <CheckCircle2 className="mx-auto size-6 text-primary" aria-hidden="true" />
            <p className="font-medium text-foreground">No findings</p>
            <p className="mx-auto max-w-md">
              {suppressions.length > 0
                ? 'Suppressed rules are listed below. Restore one to show its findings again.'
                : 'The inspected files passed every rule Arbor runs.'}
            </p>
          </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Filter by severity" className="-ml-2 flex flex-wrap items-center gap-0.5">
                <Button
                  variant={severity === 'all' ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={severity === 'all'}
                  onClick={() => setSeverity('all')}
                  className="h-8 gap-1.5 border-transparent px-2.5"
                >
                  All <span className="text-muted-foreground">{findings.length}</span>
                </Button>
                {SEVERITIES.map((item) => (
                  <Button
                    key={item.key}
                    variant={severity === item.key ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={severity === item.key}
                    onClick={() => setSeverity(item.key)}
                    className="h-8 gap-1.5 border-transparent px-2.5"
                  >
                    {item.label} <span className="text-muted-foreground">{countOf(item.key)}</span>
                  </Button>
                ))}
              </div>
              <select
                value={category}
                aria-label="Filter findings by category"
                onChange={(event) => setCategory(event.target.value)}
                className="h-8 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="all">All categories</option>
                {/* Keeps a linked category selectable when this report has none of it. */}
                {(category === 'all' || categories.includes(category) ? categories : [category, ...categories]).map((item) => (
                  <option key={item} value={item}>
                    {item.charAt(0).toUpperCase() + item.slice(1).replace(/([A-Z])/g, (letter) => ` ${letter.toLowerCase()}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
                <Input
                  aria-label="Search findings"
                  placeholder="Search title, file, or rule…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-8 w-48 pl-8 text-sm sm:w-64"
                />
              </div>
              {isFiltered && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
              {promptCount > 0 && (
                <CopyButton
                  getText={() => buildFixPrompt(promptContext, filtered)}
                  label={`Copy AI prompt for ${promptCount === filtered.length ? '' : 'top '}${promptCount}`}
                  title="Copies a ready-to-paste prompt for your AI coding tool. Nothing is sent anywhere."
                />
              )}
            </div>
          </div>

          {filtered.length === 0 ? (
              <div className="space-y-3 py-12 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">No findings match these filters</p>
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              </div>
          ) : (
            <div className="space-y-8">
              {SEVERITIES.map((item) => {
                const group = filtered.filter((finding) => finding.severity === item.key)
                if (group.length === 0) return null
                return (
                  <section key={item.key} aria-label={item.label} className="space-y-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      {item.label} <span className="font-normal text-muted-foreground">{group.length}</span>
                    </h3>
                    <div className="divide-y divide-border/70 border-y border-border/70">
                      {groupByTitle(group).map((same) =>
                        same.length < GROUP_FROM ? (
                          same.map(renderFinding)
                        ) : (
                          <details key={same[0].title} className="group/same">
                            <summary className="flex cursor-pointer list-none items-start gap-3 py-3 text-sm hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                              <SeverityIcon severity={item.key} />
                              <span className="flex-1 font-medium text-foreground">{same[0].title}</span>
                              <span className="text-xs text-muted-foreground">{same.length} places</span>
                              <ChevronRight
                                className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open/same:rotate-90 motion-reduce:transition-none"
                                aria-hidden="true"
                              />
                            </summary>
                            <div className="ml-7 divide-y divide-border/70 border-t border-border/70">
                              {same.map(renderFinding)}
                            </div>
                          </details>
                        )
                      )}
                    </div>
                  </section>
                )
              })}
            </div>
          )}
        </>
      )}

      <SuppressedFindings
        suppressions={suppressions}
        onRestore={(id) => restore.mutate({ slug, id })}
        pending={restore.isPending}
      />
    </div>
  )
}
