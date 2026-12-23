'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, GitMerge, Loader2, MinusCircle, RefreshCw, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Section } from '@/components/ui/section'
import { CopyButton } from '@/components/ui/copy-button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  buildPullRequestPrompt,
  canMerge,
  pullRequestBlockers,
  type CheckState,
  type PullRequestSummary,
} from '@/lib/pull-requests'
import { trpc } from '@/lib/trpc'
import { LocalTime } from '@/components/ui/local-time'
import { cn } from '@/lib/utils'

const CHECK_ICONS: Record<CheckState, { icon: typeof XCircle; style: string; label: string }> = {
  passed: { icon: CheckCircle2, style: 'text-primary', label: 'Passed' },
  failed: { icon: XCircle, style: 'text-red-600 dark:text-red-400', label: 'Failed' },
  running: { icon: CircleDashed, style: 'text-amber-600 dark:text-amber-400', label: 'Running' },
  skipped: { icon: MinusCircle, style: 'text-muted-foreground', label: 'Skipped' },
}

const METHOD_LABELS = { squash: 'Squash and merge', merge: 'Create a merge commit', rebase: 'Rebase and merge' } as const
type Method = keyof typeof METHOD_LABELS

function CheckIcon({ state }: { state: CheckState }) {
  const { icon: Icon, style, label } = CHECK_ICONS[state]
  return <Icon className={cn('size-3.5 shrink-0', style)} aria-label={label} role="img" />
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-xs text-red-600 dark:text-red-300">
      {message}
    </p>
  )
}

export function MaintainPanel({ slug, repoFullName }: { slug: string; repoFullName: string }) {
  const overview = trpc.maintain.overview.useQuery({ slug }, { refetchInterval: 30_000 })
  const refetch = () => void overview.refetch()
  const [merging, setMerging] = useState<PullRequestSummary | null>(null)
  const [method, setMethod] = useState<Method | null>(null)
  const merge = trpc.maintain.merge.useMutation({
    onSuccess: () => {
      setMerging(null)
      refetch()
    },
  })
  const updateBranch = trpc.maintain.updateBranch.useMutation({ onSuccess: refetch })
  const rerun = trpc.maintain.rerunFailed.useMutation({ onSuccess: refetch })

  if (overview.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading pull requests and workflow runs…
      </p>
    )
  }
  if (!overview.data) {
    return (
      <div className="space-y-3">
        <ErrorNote message={overview.error?.message ?? 'Pull requests could not be loaded.'} />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={refetch}>
            Try again
          </Button>
          {overview.error?.data?.code === 'PRECONDITION_FAILED' && (
            <Button asChild size="sm">
              <Link href="/settings?tab=connections">Connect GitHub</Link>
            </Button>
          )}
        </div>
      </div>
    )
  }

  const { pullRequests, runs, runsError, canWrite, mergeMethods, openIssues, openPullRequests } = overview.data
  const selectedMethod = method && mergeMethods.includes(method) ? method : mergeMethods[0]

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>
          <span className="font-semibold text-foreground">{openPullRequests}</span> open pull{' '}
          {openPullRequests === 1 ? 'request' : 'requests'},{' '}
          <a
            href={`https://github.com/${repoFullName}/issues`}
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline"
          >
            {openIssues} open {openIssues === 1 ? 'issue' : 'issues'}
          </a>
          {!canWrite && '. You have read-only access, so merge and re-run are hidden.'}
        </p>
        <Button variant="outline" size="sm" onClick={refetch} disabled={overview.isFetching}>
          <RefreshCw className={cn(overview.isFetching && 'animate-spin')} aria-hidden="true" /> Refresh
        </Button>
      </div>

      {/* A failed background refresh keeps the last data, so say it may be old. */}
      {overview.error && <ErrorNote message={`Showing the last loaded data. ${overview.error.message}`} />}
      {updateBranch.error && <ErrorNote message={updateBranch.error.message} />}
      {rerun.error && <ErrorNote message={rerun.error.message} />}

      <section aria-label="Open pull requests" className="divide-y divide-border">
        {pullRequests.length === 0 && (
          <p className="text-sm text-muted-foreground">No open pull requests.</p>
        )}
        {pullRequests.map((pr) => {
          const blockers = pullRequestBlockers(pr)
          return (
            <article key={pr.number} className="space-y-3 py-5 text-sm first:pt-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-base font-medium text-foreground">
                      <a href={pr.url} target="_blank" rel="noreferrer" className="hover:text-primary">
                        {pr.title} <span className="font-normal text-muted-foreground">#{pr.number}</span>
                      </a>
                    </h3>
                    <p className="text-muted-foreground">
                      {pr.author} wants to merge <code className="break-all font-mono text-foreground">{pr.headBranch}</code> into{' '}
                      <code className="font-mono text-foreground">{pr.baseBranch}</code>, {pr.changedFiles}{' '}
                      {pr.changedFiles === 1 ? 'file' : 'files'}, <span className="text-primary">+{pr.additions}</span>{' '}
                      <span className="text-red-600 dark:text-red-400">-{pr.deletions}</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {pr.isDraft && <Badge variant="secondary">Draft</Badge>}
                      {pr.firstTimeContributor && <Badge variant="secondary">First-time contributor</Badge>}
                      {pr.reviewDecision === 'APPROVED' && <Badge variant="secondary">Approved</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {blockers.length > 0 && (
                      <CopyButton
                        getText={() => buildPullRequestPrompt(repoFullName, pr)}
                        label="Copy AI prompt"
                      />
                    )}
                    {canWrite && pr.mergeState === 'BEHIND' && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={updateBranch.isPending}
                        onClick={() => updateBranch.mutate({ slug, number: pr.number, headSha: pr.headSha })}
                      >
                        Update branch
                      </Button>
                    )}
                    {canWrite && selectedMethod && (
                      <Button
                        size="sm"
                        disabled={!canMerge(pr)}
                        title={canMerge(pr) ? undefined : 'Resolve the blockers below first'}
                        onClick={() => {
                          merge.reset()
                          setMerging(pr)
                        }}
                      >
                        <GitMerge aria-hidden="true" /> Merge…
                      </Button>
                    )}
                  </div>
                </div>

                {blockers.length > 0 ? (
                  <ul className="space-y-1.5 border-l-2 border-amber-500 pl-3">
                    {blockers.map((blocker) => (
                      <li key={blocker.title} className="flex gap-2">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        <span>
                          <span className="font-medium text-foreground">{blocker.title}.</span>{' '}
                          <span className="text-muted-foreground">{blocker.fix}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    {pr.mergeable === 'UNKNOWN' ? (
                      'GitHub is still working out whether this can merge. Refresh in a moment.'
                    ) : (
                      <>
                        <CheckCircle2 className="size-3.5 text-primary" aria-hidden="true" /> Ready to merge.
                      </>
                    )}
                  </p>
                )}

                {pr.checks.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                      {pr.checks.filter((check) => check.state === 'passed').length} of {pr.checks.length} checks passed
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {pr.checks.map((check, index) => (
                        <li key={`${check.name}-${index}`} className="flex items-center gap-2">
                          <CheckIcon state={check.state} />
                          {check.url ? (
                            <a href={check.url} target="_blank" rel="noreferrer" className="hover:text-primary hover:underline">
                              {check.name}
                            </a>
                          ) : (
                            check.name
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
            </article>
          )
        })}
        {openPullRequests > pullRequests.length && (
          <p className="text-xs text-muted-foreground">Showing the {pullRequests.length} most recently updated.</p>
        )}
      </section>

      <Section title="Recent workflow runs">
          {runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{runsError ?? 'No GitHub Actions runs in this repository.'}</p>
          ) : (
            <ul className="divide-y divide-border/60 border-y border-border/60 text-sm">
              {runs.map((run) => (
                <li key={run.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CheckIcon state={run.state} />
                    <div className="min-w-0">
                      <a
                        href={run.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary"
                      >
                        {run.name} <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                      <p className="break-words text-muted-foreground">
                        {run.title} on <span className="font-mono">{run.branch}</span>,{' '}
                        <LocalTime value={run.createdAt} />
                      </p>
                    </div>
                  </div>
                  {canWrite && run.state === 'failed' && (
                    <Button
                      variant="outline"
                      size="sm"
                     
                      disabled={rerun.isPending}
                      onClick={() => rerun.mutate({ slug, runId: run.id })}
                    >
                      Re-run failed jobs
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
      </Section>

      <Dialog open={merging !== null} onOpenChange={(open) => !open && !merge.isPending && setMerging(null)}>
        {merging && selectedMethod && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Merge pull request #{merging.number}?</DialogTitle>
              <DialogDescription>
                This merges “{merging.title}” into {merging.baseBranch} on GitHub at commit {merging.headSha.slice(0, 7)}. If
                someone pushes first, GitHub refuses the merge.
              </DialogDescription>
            </DialogHeader>
            {pullRequestBlockers(merging).length > 0 && (
              <p className="text-sm text-amber-600 dark:text-amber-400">
                Still open: {pullRequestBlockers(merging).map((blocker) => blocker.title).join('; ')}.
              </p>
            )}
            <label className="flex flex-wrap items-center gap-2 text-sm">
              Method
              <select
                value={selectedMethod}
                onChange={(event) => setMethod(event.target.value as Method)}
                className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
              >
                {mergeMethods.map((option) => (
                  <option key={option} value={option}>
                    {METHOD_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>
            {merge.error && <ErrorNote message={merge.error.message} />}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setMerging(null)} disabled={merge.isPending}>
                Cancel
              </Button>
              <Button
                disabled={merge.isPending}
                onClick={() =>
                  merge.mutate({ slug, number: merging.number, headSha: merging.headSha, method: selectedMethod })
                }
              >
                {merge.isPending ? 'Merging…' : METHOD_LABELS[selectedMethod]}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
