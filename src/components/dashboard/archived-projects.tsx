'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { Disclosure } from '@/components/ui/section'
import { trpc } from '@/lib/trpc'

interface ArchivedProjectsProps {
  projects: { id: string; slug: string; name: string; repoFullName: string }[]
}

export function ArchivedProjects({ projects }: ArchivedProjectsProps) {
  const router = useRouter()
  const restore = trpc.project.restore.useMutation({ onSuccess: () => router.refresh() })
  if (projects.length === 0) return null
  return (
    <Disclosure title="Archived projects" summary={String(projects.length)}>
      {restore.error && <Notice tone="error">{restore.error.message}</Notice>}
      <ul className="divide-y divide-border/60 text-sm">
        {projects.map((project) => (
          <li key={project.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="font-medium text-foreground">{project.name}</span>{' '}
              <span className="break-all text-muted-foreground">{project.repoFullName}</span>
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={restore.isPending}
              onClick={() => restore.mutate({ slug: project.slug })}
            >
              Restore
            </Button>
          </li>
        ))}
      </ul>
    </Disclosure>
  )
}
