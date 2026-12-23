import Link from 'next/link'
import { Github } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function NoProjects() {
  return (
    <div className="max-w-md space-y-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Connect your first repository</h1>
      <p className="leading-relaxed text-muted-foreground">
        Pick a GitHub repository and Arbor maps its structure, scores it and lists what to fix first. You see the
        permissions before anything is read.
      </p>
      <Button asChild>
        <Link href="/projects/new">
          <Github aria-hidden="true" /> Choose a repository
        </Link>
      </Button>
    </div>
  )
}
