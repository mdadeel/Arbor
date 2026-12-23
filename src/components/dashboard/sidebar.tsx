'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { FolderGit2, LayoutDashboard, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ScoreBadge } from '@/components/dashboard/score-badge'
import { CommandProject } from '@/components/dashboard/command-menu'
import { UserMenu } from '@/components/dashboard/user-menu'
import { Logo } from '@/components/ui/logo'

interface SidebarProps {
  user: {
    id: string
    name?: string | null
    email?: string | null
    image?: string | null
  }
  projects?: CommandProject[]
  className?: string
  onNavigate?: () => void
}

const GLOBAL_NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/projects', label: 'Projects', icon: FolderGit2 },
]

const VISIBLE_PROJECTS = 10

const linkClass = (active: boolean) =>
  cn(
    'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active ? 'bg-accent font-medium text-foreground' : 'text-label-secondary hover:bg-muted hover:text-foreground'
  )

export function Sidebar({ user, projects = [], className, onNavigate }: SidebarProps) {
  const pathname = usePathname()
  const currentSlug = pathname.match(/^\/projects\/([^/]+)/)?.[1]
  const listed = projects.filter((project, index) => index < VISIBLE_PROJECTS || project.slug === currentSlug)

  return (
    <aside
      suppressHydrationWarning
      className={cn('flex h-full w-60 shrink-0 select-none flex-col overflow-hidden border-r border-border text-foreground', className)}
    >
      <div className="flex h-12 shrink-0 items-center px-5">
        <Link href="/" onClick={onNavigate} aria-label="Arbor home">
          <Logo size="sm" showWordmark />
        </Link>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-3">
        <nav aria-label="Main" className="space-y-0.5">
          {GLOBAL_NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={pathname === href ? 'page' : undefined}
              className={linkClass(pathname === href)}
            >
              <Icon className="size-4 shrink-0 text-label-tertiary" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>

        <nav aria-label="Your projects">
          <div className="flex items-center justify-between py-1 pl-2.5 pr-1">
            <h2 className="text-xs text-label-tertiary">Your projects</h2>
            <Link
              href="/projects/new"
              onClick={onNavigate}
              aria-label="Add project"
              className="rounded-md p-1 text-label-tertiary transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="space-y-0.5">
            {listed.map((project) => (
              <Link
                key={project.id}
                href={`/projects/${project.slug}`}
                onClick={onNavigate}
                aria-current={project.slug === currentSlug ? 'page' : undefined}
                className={linkClass(project.slug === currentSlug)}
              >
                <span className="min-w-0 flex-1 truncate">{project.name}</span>
                <ScoreBadge
                  score={(project.latestScores as { overall?: number } | null)?.overall}
                  className="text-xs font-normal text-label-tertiary"
                />
              </Link>
            ))}
            {projects.length > listed.length && (
              <Link href="/projects" onClick={onNavigate} className={linkClass(false)}>
                All {projects.length} projects
              </Link>
            )}
          </div>
        </nav>
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <UserMenu user={user} showDetails />
      </div>
    </aside>
  )
}
