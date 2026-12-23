import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Lock, Plus } from 'lucide-react'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getServerCaller } from '@/server/caller'
import { Button } from '@/components/ui/button'
import { LocalTime } from '@/components/ui/local-time'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ArchivedProjects } from '@/components/dashboard/archived-projects'
import { AutoRefresh } from '@/components/dashboard/auto-refresh'
import { NoProjects } from '@/components/dashboard/no-projects'
import { ScoreBadge } from '@/components/dashboard/score-badge'
import { Sparkline } from '@/components/dashboard/sparkline'
import { StatusBadge } from '@/components/dashboard/status-badge'
import { getProjectScanPresentation } from '@/lib/analysis-status'

export const metadata = { title: 'Projects' }

export default async function ProjectsPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/login')

  const caller = await getServerCaller()
  const [projects, archived] = await Promise.all([caller.project.list(), caller.project.archived()])

  const rows = projects.map((project) => {
    const stack = project.detectedStack as { framework?: string; languages?: string[] } | null
    // Analyses arrive newest first; the sparkline reads oldest to newest.
    const completed = project.analyses.filter((analysis) => analysis.status === 'completed')
    return {
      project,
      scan: getProjectScanPresentation(project),
      score: (project.latestScores as { overall?: number | null } | null)?.overall,
      stack: [stack?.framework, ...(stack?.languages ?? []).slice(0, 2)].filter(Boolean).join(', '),
      trend: completed.flatMap(({ overallScore }) => (overallScore == null ? [] : [overallScore])).reverse(),
      latest: completed[0],
    }
  })

  return (
    <div className="space-y-6">
      <AutoRefresh active={rows.some(({ scan }) => scan.isWaiting || scan.isProcessing)} />
      {projects.length === 0 ? (
        <NoProjects />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
            <Button asChild size="sm">
              <Link href="/projects/new">
                <Plus aria-hidden="true" /> Add project
              </Link>
            </Button>
          </div>
          <Table aria-label="Connected projects">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-0">Project</TableHead>
                <TableHead>Score</TableHead>
                <TableHead className="hidden md:table-cell">Trend</TableHead>
                <TableHead className="hidden sm:table-cell">Findings</TableHead>
                <TableHead className="hidden lg:table-cell">Stack</TableHead>
                <TableHead className="hidden sm:table-cell">Last scan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ project, scan, score, stack, trend, latest }) => (
                <TableRow key={project.id}>
                  <TableCell className="max-w-0 py-3 pl-0 sm:max-w-xs">
                    <Link href={`/projects/${project.slug}`} className="block hover:text-primary">
                      <span className="flex items-center gap-1.5 font-medium">
                        <span className="truncate">{project.name}</span>
                        {project.repoPrivate && <Lock className="size-3 shrink-0 text-muted-foreground" aria-label="Private" />}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{project.repoFullName}</span>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <ScoreBadge score={score} />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Sparkline values={trend} label={`${project.name} score trend`} />
                  </TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">
                    {latest?.findingsCount ?? '—'}
                    {(latest?.criticalFindingsCount ?? 0) > 0 && (
                      <span className="text-red-600 dark:text-red-400">, {latest.criticalFindingsCount} critical</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{stack || '—'}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {scan.isCompleted ? <LocalTime value={project.analyses[0].createdAt} ago /> : <StatusBadge status={scan.statusKey} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      <ArchivedProjects projects={archived} />
    </div>
  )
}
