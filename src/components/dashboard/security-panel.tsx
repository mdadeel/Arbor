import Link from 'next/link'
import { AlertCircle, AlertTriangle, Info } from 'lucide-react'
import { Disclosure } from '@/components/ui/section'
import type { SecurityOverview } from '@/server/services/security-overview'

const SEVERITY = {
  critical: { label: 'Critical', icon: AlertCircle, tone: 'text-red-600 dark:text-red-400' },
  warning: { label: 'Warning', icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400' },
  info: { label: 'Suggestion', icon: Info, tone: 'text-muted-foreground' },
}

/** Open security findings across projects, collapsed because the attention list already names the affected ones. */
export function SecurityPanel({ overview, projectCount }: { overview: SecurityOverview; projectCount: number }) {
  const unscanned = projectCount - overview.scannedProjects
  const summary =
    overview.scannedProjects === 0
      ? 'nothing scanned yet'
      : overview.total === 0
        ? 'none open'
        : `${overview.total} open in ${overview.affectedProjects} ${overview.affectedProjects === 1 ? 'project' : 'projects'}`
  return (
    <div className="border-b border-border">
      <Disclosure title="Security findings in all projects" summary={summary}>
        {overview.issues.length > 0 && (
          <ul className="divide-y divide-border/60 text-sm">
            {overview.issues.map((issue, index) => {
              const { label, icon: Icon, tone } = SEVERITY[issue.severity]
              return (
                <li key={`${issue.project.slug}-${issue.title}-${index}`}>
                  <Link
                    href={`/projects/${issue.project.slug}?tab=findings&category=security`}
                    className="flex items-start gap-3 py-2.5 hover:bg-muted/40"
                  >
                    <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-label={label} />
                    <span className="min-w-0">
                      <span className="text-foreground">{issue.title}</span>
                      <span className="block break-all text-xs text-muted-foreground">
                        {issue.project.name}
                        {issue.file && `, ${issue.file}${issue.line ? `:${issue.line}` : ''}`}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        <p className="pt-2 text-xs text-muted-foreground">
          {overview.total > overview.issues.length && `Showing the ${overview.issues.length} most severe. `}
          {unscanned > 0
            ? `${unscanned} ${unscanned === 1 ? 'project has' : 'projects have'} no completed scan, so ${unscanned === 1 ? 'its' : 'their'} security is unknown.`
            : 'From the latest completed scan of each project.'}
        </p>
      </Disclosure>
    </div>
  )
}
