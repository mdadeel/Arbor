'use client'

import { Button } from '@/components/ui/button'

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg space-y-3 py-16 text-center">
      <h1 className="font-display text-xl font-semibold">This page could not load</h1>
      <p className="text-sm text-muted-foreground">
        Your projects and reports are not affected. Try again; if it keeps failing, report it
        {error.digest ? (
          <>
            {' '}
            with code <code className="font-mono text-foreground">{error.digest}</code>
          </>
        ) : null}
        .
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  )
}
