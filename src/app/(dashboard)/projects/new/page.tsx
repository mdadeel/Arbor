'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ExternalLink,
  Eye,
  EyeOff,
  Github,
  Key,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import { signIn } from 'next-auth/react'
import { trpc } from '@/lib/trpc'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Notice } from '@/components/ui/notice'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { GitHubRepo } from '@/server/services/github'

export default function NewProjectPage() {
  const router = useRouter()
  const utils = trpc.useUtils()
  const [query, setQuery] = useState('')
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null)

  // Accounts query
  const accounts = trpc.github.listAccounts.useQuery()

  // Selected account or default
  const activeAccountId =
    selectedAccountId ??
    accounts.data?.find((a) => a.isDefault)?.id ??
    accounts.data?.[0]?.id

  // Repos query parameterized by activeAccountId
  const repos = trpc.github.listRepos.useQuery(
    { accountId: activeAccountId },
    { enabled: Boolean(accounts.data && accounts.data.length > 0) }
  )

  const installUrl = trpc.github.installUrl.useQuery().data

  const connected = trpc.project.list.useQuery().data

  const create = trpc.project.create.useMutation({
    onSuccess: (project) => router.push(`/projects/${project.slug}`),
  })

  const [error, setError] = useState<string | null>(null)
  const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null)

  // Quick connect PAT modal
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false)
  const [patToken, setPatToken] = useState('')
  const [patLabel, setPatLabel] = useState('')
  const [showPat, setShowPat] = useState(false)
  const [patError, setPatError] = useState<string | null>(null)

  const addAccountMutation = trpc.github.addAccount.useMutation({
    onSuccess: (newAcc) => {
      utils.github.listAccounts.invalidate()
      utils.github.listRepos.invalidate()
      setSelectedAccountId(newAcc.id)
      setIsConnectModalOpen(false)
      setPatToken('')
      setPatLabel('')
      setPatError(null)
    },
    onError: (err) => {
      setPatError(err.message)
    },
  })

  const reposData = useMemo(() => repos.data?.repos ?? [], [repos.data?.repos])
  const isPublicFallback = repos.data?.isPublicFallback ?? false
  const warningMessage = repos.data?.warning

  const filtered = useMemo(() => {
    const q = query.toLowerCase()
    return reposData.filter(
      (r) => r.name.toLowerCase().includes(q) || r.fullName.toLowerCase().includes(q)
    )
  }, [reposData, query])

  async function addRepo(repo: GitHubRepo) {
    setError(null)
    setSelectedRepoId(repo.id)
    create.mutate(
      {
        name: repo.name,
        description: repo.description ?? undefined,
        repoFullName: repo.fullName,
        repoUrl: repo.url,
        defaultBranch: repo.defaultBranch,
        repoPrivate: repo.private,
      },
      {
        onError: (e) => {
          setError(e.message)
          setSelectedRepoId(null)
        },
      }
    )
  }

  const handleQuickConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setPatError(null)
    if (!patToken.trim()) {
      setPatError('Access token is required')
      return
    }
    addAccountMutation.mutate({
      token: patToken.trim(),
      accountName: patLabel.trim() || undefined,
    })
  }

  const activeAccount = accounts.data?.find((a) => a.id === activeAccountId)

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Add project</h1>
          <p className="text-sm text-muted-foreground">Pick a repository. You start the first scan yourself.</p>
        </div>

        {/* Account Selector */}
        {accounts.data && accounts.data.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Account</span>
            <Select
              value={activeAccountId ?? ''}
              onValueChange={(val) => {
                if (val === '__add_new__') {
                  setIsConnectModalOpen(true)
                } else {
                  setSelectedAccountId(val)
                }
              }}
            >
              <SelectTrigger className="h-8 w-56 text-sm">
                <SelectValue placeholder="Select account..." />
              </SelectTrigger>
              <SelectContent>
                {accounts.data.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id} className="text-sm">
                    @{acc.username} {acc.accountName ? `(${acc.accountName})` : ''} {acc.isDefault ? '(default)' : ''}
                  </SelectItem>
                ))}
                <SelectItem value="__add_new__" className="text-xs text-primary font-medium">
                  + Add another GitHub account
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* Quick Connect Token Modal */}
      <Dialog open={isConnectModalOpen} onOpenChange={setIsConnectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <Key className="h-4 w-4 text-primary" />
              Add a GitHub account
            </DialogTitle>
            <DialogDescription className="text-xs">
              Paste a personal access token that can read your repositories.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleQuickConnectSubmit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="quickAccountLabel" className="text-xs font-medium">
                Name (optional)
              </Label>
              <Input
                id="quickAccountLabel"
                placeholder="e.g. Work, Personal, or Org Name"
                value={patLabel}
                onChange={(e) => setPatLabel(e.target.value)}
                className="h-8 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quickPatToken" className="text-xs font-medium">
                Personal access token
              </Label>
              <div className="relative">
                <Input
                  id="quickPatToken"
                  type={showPat ? 'text' : 'password'}
                  placeholder="ghp_... or github_pat_..."
                  value={patToken}
                  onChange={(e) => setPatToken(e.target.value)}
                  className="h-8 pr-9 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPat(!showPat)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPat ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Requires <code className="font-mono text-[10px]">repo</code> and{' '}
                <code className="font-mono text-[10px]">read:user</code> scopes. Stored encrypted.
              </p>
            </div>

            {patError && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{patError}</span>
              </div>
            )}

            <div className="rounded-md border border-border/70 bg-muted/20 p-2.5 text-xs flex items-center justify-between">
              <span className="text-muted-foreground text-[11px]">Generate a token on GitHub:</span>
              <a
                href="https://github.com/settings/tokens/new?scopes=repo,read:user&description=Arbor"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-primary hover:underline flex items-center gap-1"
              >
                Create token
                <ExternalLink className="h-2.5 w-2.5" />
              </a>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsConnectModalOpen(false)}
                className="text-xs h-8"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={addAccountMutation.isPending}
                className="text-xs h-8 gap-1.5"
              >
                {addAccountMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Add account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name…"
            className="h-9 pl-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-3">
          {repos.data && (
            <span className="text-xs text-muted-foreground ">
              {filtered.length} of {reposData.length} repositories
            </span>
          )}
          {installUrl && activeAccount?.tokenType === 'app' && !repos.data?.needsInstall && (
            <Button asChild size="sm" variant="outline" className="text-xs h-8 gap-1.5">
              <a href={installUrl}>
                <Plus className="h-3.5 w-3.5" />
                Choose repositories
              </a>
            </Button>
          )}
        </div>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {/* Public Repositories Fallback Banner */}
      {isPublicFallback && (
        <div className="flex flex-col justify-between gap-3 border-l-2 border-amber-500 py-1 pl-3 text-sm sm:flex-row sm:items-center">
          <div>
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">Showing public repositories only</p>
              <p className="text-muted-foreground">
                {warningMessage ??
                  'Your GitHub token is expired or invalid. Showing your public repositories. Reconnect your GitHub account to access private repositories.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {installUrl && repos.data?.needsInstall ? (
              <Button asChild size="sm" className="text-xs h-8 gap-1.5">
                <a href={installUrl}>
                  <Github className="h-3.5 w-3.5" />
                  Choose repositories
                </a>
              </Button>
            ) : (
              <Button
                size="sm"
                variant="default"
                onClick={() => signIn('github', { callbackUrl: '/projects/new' })}
                className="text-xs h-8 gap-1.5"
              >
                <Github className="h-3.5 w-3.5" />
                Reconnect GitHub
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsConnectModalOpen(true)}
              className="text-xs h-8 gap-1.5"
            >
              <Key className="h-3.5 w-3.5" />
              Use a token
            </Button>
          </div>
        </div>
      )}

      {/* No Accounts Connected State */}
      {!accounts.isLoading && (!accounts.data || accounts.data.length === 0) && (
        <Card className="border-border">
          <CardContent className="py-12 text-center space-y-3">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-muted">
              <Github className="h-5 w-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">No GitHub account connected</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1">
                Sign in with GitHub again, or use a personal access token.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <Button
                size="sm"
                onClick={() => signIn('github', { callbackUrl: '/projects/new' })}
                className="text-xs h-8 gap-1.5"
              >
                <Github className="h-3.5 w-3.5" />
                Connect with GitHub
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsConnectModalOpen(true)}
                className="text-xs h-8 gap-1.5"
              >
                <Key className="h-3.5 w-3.5" />
                Use a token
              </Button>
              <Link href="/settings">
                <Button size="sm" variant="outline" className="text-xs h-8">
                  Open settings
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Repos Loading Skeleton */}
      {repos.isLoading && (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-md" />
          ))}
        </div>
      )}

      {/* Repos Error / Token Expired State */}
      {repos.isError && (
        <Card>
          <CardContent className="py-8 text-center space-y-3">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Your repositories could not be loaded
              </p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                {repos.error?.message ?? 'GitHub token is expired, invalid, or permissions are insufficient.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Button
                size="sm"
                onClick={() => signIn('github', { callbackUrl: '/projects/new' })}
                className="text-xs h-8 gap-1.5"
              >
                <Github className="h-3.5 w-3.5" />
                Reconnect GitHub
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsConnectModalOpen(true)}
                className="text-xs h-8 gap-1.5"
              >
                <Key className="h-3.5 w-3.5" />
                Use a token
              </Button>
              <Link href="/settings">
                <Button size="sm" variant="outline" className="text-xs h-8">
                  Open settings
                </Button>
              </Link>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => repos.refetch()}
                className="text-xs h-8 gap-1"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty Filter State */}
      {repos.data && filtered.length === 0 && (
        <div className="py-12 text-center text-xs text-muted-foreground">
          {query ? <>No repositories found matching &quot;{query}&quot;.</> : 'No repositories to show yet.'}
        </div>
      )}

      {/* Repositories List */}
      <ul className="divide-y divide-border/70 border-y border-border/70">
        {filtered.map((repo) => {
          const existing = connected?.find((project) => project.repoFullName === repo.fullName)
          const isPending = create.isPending && selectedRepoId === repo.id
          return (
            <li key={repo.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <span className="truncate">{repo.fullName}</span>
                  {repo.private && <Lock className="size-3 shrink-0 text-muted-foreground" aria-label="Private" />}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {[repo.language, repo.description].filter(Boolean).join('. ') || `Default branch ${repo.defaultBranch}`}
                </p>
              </div>
              {existing ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/projects/${existing.slug}`} aria-label={`Open ${repo.fullName}`}>
                    Open
                  </Link>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={create.isPending}
                  onClick={() => addRepo(repo)}
                  aria-label={`Add ${repo.fullName}`}
                >
                  {isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
                  {isPending ? 'Adding…' : 'Add'}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
