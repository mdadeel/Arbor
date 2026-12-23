import { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { githubConfigured } from '@/lib/env'
import { GithubSignInButton } from '@/components/auth/github-sign-in-button'
import { Logo } from '@/components/ui/logo'
import { ThemeToggle } from '@/components/dashboard/theme-toggle'

export const metadata = {
  // The root title template appends "| Arbor", so the page title omits the brand.
  title: 'Sign in',
  description: 'Sign in to Arbor with GitHub to scan your repositories.',
  alternates: { canonical: '/login' },
  robots: { index: false, follow: true },
}

export const dynamic = 'force-dynamic'

export default async function LoginPage() {
  const session = await getServerSession(authOptions)
  if (session?.user) {
    redirect('/dashboard')
  }
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" aria-label="Arbor home">
          <Logo size="sm" showWordmark />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 pb-24">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Sign in to Arbor</h1>
          <p className="leading-relaxed text-muted-foreground">
            GitHub shows you what Arbor can reach before you agree. Scans read a temporary copy that is deleted afterwards.
          </p>
        </div>
        <Suspense fallback={<div className="h-10" />}>
          <GithubSignInButton configured={githubConfigured} />
        </Suspense>
        <p className="text-sm leading-relaxed text-muted-foreground">
          By continuing you agree to the{' '}
          <Link href="/terms" className="text-foreground underline underline-offset-4 hover:text-primary">
            terms
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="text-foreground underline underline-offset-4 hover:text-primary">
            privacy policy
          </Link>
          .
        </p>
      </main>
    </div>
  )
}
