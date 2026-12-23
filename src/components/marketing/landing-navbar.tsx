'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Menu, X } from 'lucide-react'
import { ThemeToggle } from '@/components/dashboard/theme-toggle'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'

const NAV_LINKS = [
  { label: 'Example report', href: '#health' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Your code', href: '#security' },
  { label: 'Checks', href: '/checks' },
]

const linkClass =
  'rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function LandingNavbar({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false)

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="Arbor home">
          <Logo size="sm" showWordmark />
        </Link>

        <nav aria-label="Main" className="hidden gap-6 md:flex">
          {NAV_LINKS.map(({ label, href }) => (
            <Link key={href} href={href} className={linkClass}>
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button asChild variant="outline" size="sm">
            <Link href={signedIn ? '/dashboard' : '/login'}>{signedIn ? 'Open dashboard' : 'Sign in'}</Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="landing-menu"
            onClick={() => setOpen(!open)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </Button>
        </div>
      </div>

      <nav id="landing-menu" aria-label="Menu" hidden={!open} className="border-t border-border px-4 py-2 md:hidden">
        {NAV_LINKS.map(({ label, href }) => (
          <Link key={href} href={href} onClick={() => setOpen(false)} className={`block py-3 ${linkClass}`}>
            {label}
          </Link>
        ))}
      </nav>
    </header>
  )
}
