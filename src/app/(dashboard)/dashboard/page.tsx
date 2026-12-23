import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AlertCircle, AlertTriangle, ChevronRight, CircleDashed, Plus } from 'lucide-react'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getServerCaller } from '@/server/caller'
import { Button } from '@/components/ui/button'
import { LocalTime } from '@/components/ui/local-time'
import { Section } from '@/components/ui/section'
import { AutoRefresh } from '@/components/dashboard/auto-refresh'
import { NoProjects } from '@/components/dashboard/no-projects'
import { ScoreBadge } from '@/components/dashboard/score-badge'
import { SecurityPanel } from '@/components/dashboard/security-panel'
import { StatusBadge } from '@/components/dashboard/status-badge'
import { getProjectScanPresentation } from '@/lib/analysis-status'
import { attentionList } from '@/lib/attention'

export const metadata = { title: 'Dashboard' }

const LEVELS = {
  critical: { icon: AlertCircle, tone: 'text-red-600 dark:text-red-400' },
  warning: { icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400' },
  unknown: { icon: CircleDashed, tone: 'text-muted-foreground' },
}

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/login')

  const caller = await getServerCaller()
  const [projects, recentAnalyses, security] = await Promise.all([
    caller.project.list(),
    caller.project.recentAnalyses(),
    caller.project.securityOverview(),
  ])
  if (projects.length === 0) return <NoProjects />

  const attention = attentionList(projects, security.criticalByProject)
  const scanning = projects.some((project) => {
    const scan = getProjectScanPresentation(project)
    return scan.isWaiting || scan.isProcessing
  })

  return (
    <div className="space-y-10">
      <AutoRefresh active={scanning} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {attention.length === 0
              ? `Nothing needs you. ${projects.length === 1 ? 'Your project is' : `All ${projects.length} projects are`} scanned, scoring 80 or more, with no critical security findings.`
              : `${attention.length} of ${projects.length} ${projects.length === 1 ? 'project' : 'projects'} ${attention.length === 1 ? 'needs' : 'need'} attention.`}
          </p>
        </div>
        <Button asChild size="sm">
          <Link href="/projects/new">
            <Plus aria-hidden="true" /> Add project
          </Link>
        </Button>
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-14">
        <div className="space-y-6">
          {attention.length > 0 && (
            <Section title="Needs attention">
              <ul className="divide-y divide-border/70 border-y border-border/70">
                {attention.map(({ slug, name, level, reasons, href }) => {
                  const { icon: Icon, tone } = LEVELS[level]
                  return (
                    <li key={slug}>
                      <Link href={href} className="group flex items-start gap-3 py-3 text-sm hover:bg-muted/40">
                        <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="font-medium text-foreground">{name}</span>
                          <span className="block text-muted-foreground">{reasons.join('. ')}.</span>
                        </span>
                        <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </Section>
          )}
          <SecurityPanel overview={security} projectCount={projects.length} />
        </div>

        <Section title="Recent scans">
          {recentAnalyses.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scans yet. Open a project to run its first one.</p>
          ) : (
            <ul className="divide-y divide-border/70 border-y border-border/70">
              {recentAnalyses.map((analysis) => (
                <li key={analysis.id}>
                  <Link
                    href={`/projects/${analysis.project.slug}${analysis.status === 'completed' ? `?analysisId=${analysis.id}` : ''}`}
                    className="flex items-center justify-between gap-4 py-3 text-sm hover:bg-muted/40"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-foreground">
                        {analysis.project.name}
                        {analysis.pullRequestNumber != null && ` pull request #${analysis.pullRequestNumber}`}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        <LocalTime value={analysis.createdAt} ago />
                      </span>
                    </span>
                    {analysis.status === 'completed' ? (
                      <ScoreBadge score={analysis.overallScore} />
                    ) : (
                      <StatusBadge status={analysis.status} />
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  )
}
