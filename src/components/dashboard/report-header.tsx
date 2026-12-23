'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Award, Copy, Download, ExternalLink, Loader2, Lock, MoreHorizontal, RefreshCw, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LocalTime } from '@/components/ui/local-time'
import { Notice } from '@/components/ui/notice'
import type { AnalysisRow, ProjectReportRow } from '@/components/dashboard/project-report'
import { downloadFile, generateJsonReport, generateMarkdownReport } from '@/lib/export-report'
import { generateSarifReport } from '@/lib/sarif'
import { trpc } from '@/lib/trpc'

interface ReportHeaderProps {
  project: ProjectReportRow
  report: AnalysisRow | null
  /** Label of the scan button while it cannot be used, or null when it can. */
  busyLabel: string | null
  onAnalyze: () => void
}

export function ReportHeader({ project, report, busyLabel, onAnalyze }: ReportHeaderProps) {
  const [shareOpen, setShareOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const repoUrl = project.repoUrl.replace(/\.git\/?$/, '')

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(done)
    } catch {
      setNotice('Your browser blocked the copy. Allow clipboard access and try again.')
    }
  }
  const download = (extension: string, type: string, generate: typeof generateJsonReport) => {
    if (!report) return
    const day = new Date(report.createdAt).toISOString().slice(0, 10)
    downloadFile(`${project.slug}-analysis-${day}.${extension}`, generate(project, report), type)
  }

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
            <span className="min-w-0 break-words">{project.name}</span>
            {project.repoPrivate && <Lock className="size-4 shrink-0 text-muted-foreground" aria-label="Private repository" />}
          </h1>
          <p className="break-words text-sm text-muted-foreground">
            {project.repoFullName} on {report?.branch ?? project.defaultBranch}
            {report && (
              <>
                , scanned <LocalTime value={report.createdAt} ago />
                {report.commitSha && (
                  <>
                    {' '}
                    at <span className="font-mono text-xs">{report.commitSha.slice(0, 7)}</span>
                  </>
                )}
              </>
            )}
          </p>
          {project.description && <p className="max-w-2xl text-sm text-muted-foreground">{project.description}</p>}
        </div>

        <div className="flex items-center gap-2">
          {report && (
            <Button size="sm" disabled={busyLabel !== null || project.status === 'archived'} onClick={onAnalyze}>
              {busyLabel ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
              {busyLabel ?? 'Re-analyze'}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="size-8" aria-label="More project actions">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 [&_svg]:mr-2 [&_svg]:size-4 [&_svg]:text-muted-foreground">
              {report && (
                <>
                  <DropdownMenuItem onSelect={() => setShareOpen(true)}>
                    <Share2 aria-hidden="true" /> Share report…
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => copy(generateMarkdownReport(project, report), 'Report copied as Markdown.')}>
                    <Copy aria-hidden="true" /> Copy as Markdown
                  </DropdownMenuItem>
                  {!project.repoPrivate && (
                    <DropdownMenuItem
                      onSelect={() =>
                        copy(`![Arbor score](${window.location.origin}/api/badge/${project.id})`, 'Badge copied. Paste it into your README.')
                      }
                    >
                      <Award aria-hidden="true" /> Copy README badge
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => download('md', 'text/markdown', generateMarkdownReport)}>
                    <Download aria-hidden="true" /> Download Markdown
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => download('json', 'application/json', generateJsonReport)}>
                    <Download aria-hidden="true" /> Download JSON
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => download('sarif', 'application/sarif+json', generateSarifReport)}>
                    <Download aria-hidden="true" /> Download SARIF for GitHub
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem asChild>
                <a href={repoUrl} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden="true" /> Open on GitHub
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {notice && (
        <Notice
          action={
            <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>
              Dismiss
            </Button>
          }
        >
          {notice}
        </Notice>
      )}
      {report && <ShareDialog key={report.id} slug={project.slug} report={report} open={shareOpen} onOpenChange={setShareOpen} />}
    </header>
  )
}

interface ShareDialogProps {
  slug: string
  report: AnalysisRow
  open: boolean
  onOpenChange: (open: boolean) => void
}

function ShareDialog({ slug, report, open, onOpenChange }: ShareDialogProps) {
  const router = useRouter()
  const utils = trpc.useUtils()
  const [url, setUrl] = useState<string | null>(null)
  const refresh = async () => {
    await utils.project.analysisReport.invalidate()
    router.refresh()
  }
  const create = trpc.project.createShareLink.useMutation({
    onSuccess: async (data) => {
      setUrl(data.url)
      await refresh()
    },
  })
  const revoke = trpc.project.revokeShareLink.useMutation({
    onSuccess: async () => {
      setUrl(null)
      await refresh()
    },
  })
  const error = create.error ?? revoke.error
  const pending = create.isPending || revoke.isPending
  const shared = url !== null || Boolean(report.shareEnabled)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this report</DialogTitle>
          <DialogDescription>
            Anyone with the link can read the scores and findings of this scan, including file paths. They cannot see source
            code or other scans.
          </DialogDescription>
        </DialogHeader>
        {url ? (
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={url}
              aria-label="Share link"
              onFocus={(event) => event.currentTarget.select()}
              className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm"
            />
            <CopyButton getText={() => url} label="Copy link" size="default" />
          </div>
        ) : (
          shared && (
            <p className="text-sm text-muted-foreground">
              A link to this report is active. Arbor does not keep a readable copy of it, so creating a new link replaces the old one.
            </p>
          )
        )}
        {error && <Notice tone="error">{error.message}</Notice>}
        <DialogFooter className="gap-2">
          {shared && (
            <Button variant="outline" disabled={pending} onClick={() => revoke.mutate({ slug, analysisId: report.id })}>
              {revoke.isPending ? 'Turning off…' : 'Turn off link'}
            </Button>
          )}
          {!url && (
            <Button disabled={pending} onClick={() => create.mutate({ slug, analysisId: report.id })}>
              {create.isPending ? 'Creating…' : shared ? 'Create new link' : 'Create link'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
