'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronRight, Menu, Search, Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CommandMenu, CommandProject } from '@/components/dashboard/command-menu'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Sidebar } from '@/components/dashboard/sidebar'
import { ThemeToggle } from '@/components/dashboard/theme-toggle'

interface HeaderProps {
  projects?: CommandProject[]
  user?: {
    id: string
    name?: string | null
    email?: string | null
    image?: string | null
  }
}

export function Header({ projects = [], user }: HeaderProps) {
  const pathname = usePathname()
  const [commandOpen, setCommandOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const [section = 'dashboard', projectSlug] = pathname.split('/').filter(Boolean)
  const pageName = !projectSlug
    ? section.charAt(0).toUpperCase() + section.slice(1)
    : projectSlug === 'new'
      ? 'Add project'
      : (projects.find((project) => project.slug === projectSlug)?.name ?? projectSlug)

  return (
    <>
      <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between border-b border-border bg-background px-3 sm:px-6 gap-3 select-none">
        {/* Left: Mobile hamburger & Dynamic Breadcrumbs */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {user && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileNavOpen(true)}
              className="h-8 w-8 md:hidden text-muted-foreground hover:text-foreground shrink-0 rounded-md hover:bg-muted"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </Button>
          )}

          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm text-label-secondary">
            {projectSlug ? (
              <>
                <Link href="/projects" className="hidden transition-colors hover:text-label-primary sm:inline">
                  Projects
                </Link>
                <ChevronRight className="hidden size-3.5 shrink-0 text-label-quaternary sm:inline" aria-hidden="true" />
                <span className="truncate text-label-primary">{pageName}</span>
              </>
            ) : (
              <span className="text-label-primary">{pageName}</span>
            )}
          </nav>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setCommandOpen(true)}
          aria-label="Jump to a project"
          className="w-8 px-0 font-normal text-label-secondary sm:w-64 sm:justify-between sm:px-3"
        >
          <span className="flex items-center gap-2">
            <Search aria-hidden="true" />
            <span className="hidden sm:inline">Jump to a project…</span>
          </span>
          <kbd className="hidden font-sans text-xs text-label-tertiary sm:inline">Ctrl K</kbd>
        </Button>

        {/* Right: Actions (ThemeToggle + Settings Icon) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <ThemeToggle />

          <Button asChild variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Settings">
            <Link href="/settings">
              <Settings className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {user && (
        <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
          <SheetContent side="left" className="p-0 w-72 bg-card border-r border-border">
            <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
            <Sidebar
              user={user}
              projects={projects}
              onNavigate={() => setMobileNavOpen(false)}
              className="flex w-full h-full border-r-0"
            />
          </SheetContent>
        </Sheet>
      )}

      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} projects={projects} />
    </>
  )
}
