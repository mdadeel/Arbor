'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { Section } from '@/components/ui/section'
import { trpc } from '@/lib/trpc'

interface ProjectSettingsProps {
  slug: string
  name: string
  description: string | null
  repoFullName: string
}

export function ProjectSettings({ slug, name, description, repoFullName }: ProjectSettingsProps) {
  const router = useRouter()
  const [draftName, setDraftName] = useState(name)
  const [draftDescription, setDraftDescription] = useState(description ?? '')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmRepo, setConfirmRepo] = useState('')
  const leave = () => {
    router.push('/projects')
    router.refresh()
  }
  const update = trpc.project.update.useMutation({ onSuccess: () => router.refresh() })
  const archive = trpc.project.archive.useMutation({ onSuccess: leave })
  const remove = trpc.project.remove.useMutation({ onSuccess: leave })
  const error = update.error ?? archive.error

  return (
    <div className="space-y-10">
      {error && <Notice tone="error">{error.message}</Notice>}
      <Section title="Project details">
          <form
            className="max-w-lg space-y-4 text-sm"
            onSubmit={(event) => {
              event.preventDefault()
              update.mutate({ slug, name: draftName.trim(), description: draftDescription.trim() || null })
            }}
          >
            <label className="block space-y-1">
              <span className="font-medium">Name</span>
              <Input required maxLength={80} value={draftName} onChange={(event) => setDraftName(event.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Description</span>
              <Input maxLength={500} value={draftDescription} onChange={(event) => setDraftDescription(event.target.value)} />
            </label>
            <Button type="submit" size="sm" disabled={update.isPending || !draftName.trim()}>
              {update.isPending ? 'Saving…' : 'Save details'}
            </Button>
            {update.isSuccess && (
              <span role="status" className="ml-3 text-muted-foreground">
                Saved.
              </span>
            )}
          </form>
      </Section>

      <Section
        title="Archive or delete"
        description="Archiving stops scheduled scans and keeps every report. Deleting is permanent. Neither changes the GitHub repository."
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={archive.isPending} onClick={() => archive.mutate({ slug })}>
            {archive.isPending ? 'Archiving…' : 'Archive project'}
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
            Delete project…
          </Button>
        </div>
      </Section>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>
              Every report, suppression, and share link for this project is deleted and cannot be recovered. Type{' '}
              <strong className="font-mono text-foreground">{repoFullName}</strong> to confirm.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Repository name"
            autoComplete="off"
            value={confirmRepo}
            onChange={(event) => setConfirmRepo(event.target.value)}
          />
          {remove.error && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-300">
              {remove.error.message}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={confirmRepo !== repoFullName || remove.isPending}
              onClick={() => remove.mutate({ slug, confirmRepo })}
            >
              {remove.isPending ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
