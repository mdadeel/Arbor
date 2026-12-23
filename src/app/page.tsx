import type { Metadata } from 'next'
import { getServerSession } from 'next-auth'
import Link from 'next/link'
import { Github } from 'lucide-react'
import { authOptions } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { FaqSection } from '@/components/marketing/faq-section'
import { LandingFooter } from '@/components/marketing/landing-footer'
import { LandingNavbar } from '@/components/marketing/landing-navbar'
import { ModuleMap } from '@/components/marketing/module-map'
import { CodeHandling, ExampleReport, HowItWorks } from '@/components/marketing/product-sections'
import { buildHomeJsonLd } from '@/lib/seo-jsonld'

const appUrl = process.env.APP_URL || 'https://arborgit.vercel.app'

export const revalidate = 3600

// Canonical is set per page: the root layout deliberately does not set one,
// because Next.js would otherwise inherit it onto every route.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
}

const homeJsonLd = buildHomeJsonLd(appUrl)

export default async function HomePage() {
  const session = await getServerSession(authOptions)
  const signedIn = Boolean(session?.user)

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd).replace(/</g, '\\u003c') }}
      />
      <LandingNavbar signedIn={signedIn} />

      <main className="flex-1 space-y-24 pb-24 sm:space-y-32">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 sm:px-6 sm:pt-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
          <div className="space-y-6">
            <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              See how your codebase fits together
            </h1>
            <p className="max-w-lg text-pretty text-lg leading-relaxed text-muted-foreground">
              Arbor reads a GitHub repository, draws how its parts depend on each other, and tells you what to fix first.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button asChild size="lg">
                <Link href={signedIn ? '/dashboard' : '/login'}>
                  {!signedIn && <Github aria-hidden="true" />}
                  {signedIn ? 'Open dashboard' : 'Connect a repository'}
                </Link>
              </Button>
              <Link href="/checks" className="text-sm font-medium underline underline-offset-4 hover:text-primary">
                See every check it runs
              </Link>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              Full analysis for JavaScript and TypeScript. Structure only for Python and Go.
            </p>
          </div>
          <ModuleMap />
        </section>

        <ExampleReport />
        <HowItWorks />
        <CodeHandling />
        <FaqSection />
      </main>

      <LandingFooter />
    </div>
  )
}
