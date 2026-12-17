'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CornerDownLeft, FolderGit2, LayoutDashboard, Plus, Search, Settings } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ScoreBadge } from '@/components/dashboard/score-badge'
import { cn } from '@/lib/utils'

export interface CommandProject {
  id: string
  name: string
  slug: string
  repoFullName: string
  latestScores?: unknown
}

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projects?: CommandProject[]
}

interface CommandEntry {
  id: string
  category: string
  title: string
  subtitle?: string
  href: string
  score?: number | null
  icon: React.ReactNode
}

const STATIC_ACTIONS: Array<Omit<CommandEntry, 'category' | 'icon'>> = [
  {
    id: 'action-dashboard',
    title: 'Dashboard',
    subtitle: 'Overview of repository health and recent analyses',
    href: '/dashboard',
  },
  {
    id: 'action-all-projects',
    title: 'All Projects',
    subtitle: 'Browse all connected repositories',
    href: '/projects',
  },
  {
    id: 'action-new-project',
    title: 'Connect New Repository',
    subtitle: 'Import a GitHub repository and trigger an audit',
    href: '/projects/new',
  },
  {
    id: 'action-settings',
    title: 'Settings',
    subtitle: 'Manage profile and GitHub connection',
    href: '/settings',
  },
]

export function CommandMenu({ open, onOpenChange, projects = [] }: CommandMenuProps) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  // Global Cmd+K / Ctrl+K keyboard shortcut
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [open, onOpenChange])

  // Reset query and selection when dialog opens
  useEffect(() => {
    if (open) {
      setQuery('')
      setSelectedIndex(0)
    }
  }, [open])

  const flatItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches = (...fields: Array<string | undefined>) =>
      !q || fields.some((field) => field?.toLowerCase().includes(q))

    const entries: CommandEntry[] = []
    for (const p of projects.filter((p) => matches(p.name, p.repoFullName, p.slug)).slice(0, 6)) {
      entries.push({
        id: `project-${p.id}`,
        category: 'Projects',
        title: p.name,
        subtitle: p.repoFullName,
        href: `/projects/${p.slug}`,
        score: (p.latestScores as { overall?: number } | null)?.overall ?? null,
        icon: <FolderGit2 className="h-4 w-4 shrink-0 text-primary" />,
      })
    }
    for (const action of STATIC_ACTIONS.filter((a) => matches(a.title, a.subtitle))) {
      entries.push({
        ...action,
        category: 'Quick Navigation',
        icon:
          action.id === 'action-new-project' ? (
            <Plus className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : action.id === 'action-settings' ? (
            <Settings className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <LayoutDashboard className="h-4 w-4 shrink-0 text-muted-foreground" />
          ),
      })
    }
    return entries
  }, [projects, query])

  // Scroll active item into view when navigating via keyboard
  useEffect(() => {
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  const handleSelect = (href: string) => {
    onOpenChange(false)
    router.push(href)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (flatItems.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % flatItems.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const selected = flatItems[selectedIndex]
      if (selected) handleSelect(selected.href)
    }
  }

  const groupedSections = useMemo(() => {
    const groups: Record<string, Array<{ item: CommandEntry; flatIndex: number }>> = {}
    flatItems.forEach((item, flatIndex) => {
      ;(groups[item.category] ??= []).push({ item, flatIndex })
    })
    return groups
  }, [flatItems])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-2xl border-border bg-card shadow-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>Jump to a project</DialogTitle>
        </DialogHeader>

        {/* Search Input Bar */}
        <div className="flex items-center border-b border-border px-3.5 bg-background/50">
          <Search className="mr-2.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder="Filter projects or pages..."
            className="h-12 border-0 bg-transparent px-0 py-3 text-xs sm:text-sm focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground"
            autoFocus
          />
          {query ? (
            <button
              onClick={() => setQuery('')}
              className="text-[10px] font-mono font-semibold text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded border border-border/60 bg-muted/30 cursor-pointer transition-colors"
            >
              Clear
            </button>
          ) : (
            <kbd className="hidden sm:inline-block pointer-events-none rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              ESC
            </kbd>
          )}
        </div>

        {/* Results Container */}
        <div className="max-h-[380px] min-h-[160px] overflow-y-auto p-2 space-y-4">
          {flatItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              No matching projects or pages for &quot;{query}&quot;
            </div>
          ) : (
            Object.entries(groupedSections).map(([category, items]) => (
              <div key={category} className="space-y-1">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {category} ({items.length})
                </div>
                <div className="space-y-0.5">
                  {items.map(({ item, flatIndex }) => {
                    const isSelected = flatIndex === selectedIndex
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[flatIndex] = el
                        }}
                        onClick={() => handleSelect(item.href)}
                        onMouseEnter={() => setSelectedIndex(flatIndex)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-xs transition-colors text-left cursor-pointer',
                          isSelected
                            ? 'bg-accent text-accent-foreground ring-1 ring-border/80'
                            : 'text-foreground hover:bg-accent/60'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.icon}
                          <div className="min-w-0">
                            <p className="font-medium truncate leading-tight">{item.title}</p>
                            {item.subtitle && (
                              <p className="text-[11px] text-muted-foreground truncate leading-tight mt-0.5">
                                {item.subtitle}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.score != null && <ScoreBadge score={item.score} size="sm" />}
                          {isSelected && <CornerDownLeft className="h-3 w-3 text-muted-foreground" />}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Keyboard Navigation Footer */}
        <div className="flex items-center justify-between border-t border-border/80 bg-background/50 px-3.5 py-2 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-1 font-mono text-[10px]">
            <span className="font-semibold text-foreground">Arbor</span>
            <span>command center</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 font-mono text-[10px]">
              <kbd className="rounded border border-border/80 bg-muted/60 px-1 py-0.5">↑↓</kbd> Navigate
            </span>
            <span className="flex items-center gap-1 font-mono text-[10px]">
              <kbd className="rounded border border-border/80 bg-muted/60 px-1 py-0.5">⏎</kbd> Select
            </span>
            <span className="flex items-center gap-1 font-mono text-[10px]">
              <kbd className="rounded border border-border/80 bg-muted/60 px-1 py-0.5">Esc</kbd> Close
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
