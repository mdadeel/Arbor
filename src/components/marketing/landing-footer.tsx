import Link from 'next/link'
import { Logo } from '@/components/ui/logo'

const LINKS = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Example report', href: '/#health' },
  { label: 'Checks', href: '/checks' },
  { label: 'Terms', href: '/terms' },
  { label: 'Privacy', href: '/privacy' },
]

export function LandingFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" aria-label="Arbor home">
          <Logo size="sm" showWordmark />
        </Link>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          {LINKS.map(({ label, href }) => (
            <Link key={href} href={href} className="transition-colors hover:text-foreground">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  )
}
