'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { signIn } from 'next-auth/react'
import { Github, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'

export function GithubSignInButton({ configured }: { configured: boolean }) {
  const [loading, setLoading] = useState(false)

  const searchParams = useSearchParams()
  const error = searchParams.get('error')
  const callbackUrl = searchParams.get('callbackUrl')

  const getErrorMessage = (err: string) => {
    switch (err) {
      case 'OAuthCallback':
        return 'GitHub authorization failed. Verify your Client Secret and Authorization Callback URL in GitHub Developer Settings.'
      case 'OAuthSignin':
      case 'OAuthCreateAccount':
        return 'Could not initialize GitHub account connection. Please try again.'
      case 'Callback':
        return 'Database error while establishing user session. Verify your DATABASE_URL connection in Vercel.'
      case 'Configuration':
        return 'Server configuration issue. Verify NEXTAUTH_SECRET and NEXTAUTH_URL are set.'
      case 'AccessDenied':
        return 'Sign-in access was denied.'
      default:
        return 'An error occurred during authentication. Please try again.'
    }
  }

  const handleSignIn = async () => {
    setLoading(true)
    try {
      await signIn('github', { callbackUrl: callbackUrl || '/dashboard' })
    } catch {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{getErrorMessage(error)}</Notice>}
      {configured ? (
        <Button size="lg" className="w-full" onClick={handleSignIn} disabled={loading}>
          {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Github aria-hidden="true" />}
          {loading ? 'Opening GitHub…' : 'Continue with GitHub'}
        </Button>
      ) : (
        <Notice tone="warning">
          GitHub sign-in is not set up on this server. Whoever runs it needs to set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.
        </Notice>
      )}
    </div>
  )
}
