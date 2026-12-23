import type { Metadata } from 'next'
import Link from 'next/link'
import { LandingFooter } from '@/components/marketing/landing-footer'
import { Logo } from '@/components/ui/logo'
import { RULE_CATALOG } from '@/lib/rule-catalog'
import { SECRET_LABELS } from '@/server/analysis/checks'
import { ruleGuidance } from '@/server/analysis/finding-guidance'

const appUrl = process.env.APP_URL || 'https://arborgit.vercel.app'
const ruleCount = RULE_CATALOG.reduce((total, group) => total + group.rules.length, 0)
const description = `All ${ruleCount} checks Arbor runs on a GitHub repository: what each one detects, how sure it is, why it matters, and how to fix it.`

export const metadata: Metadata = {
  title: 'Every Code Health and Security Check',
  description,
  alternates: { canonical: '/checks' },
  openGraph: { title: 'Every check Arbor runs', description, url: '/checks', type: 'article' },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'TechArticle',
      '@id': `${appUrl}/checks#article`,
      headline: 'Every check Arbor runs',
      description,
      url: `${appUrl}/checks`,
      inLanguage: 'en',
      publisher: { '@id': `${appUrl}/#organization` },
      about: { '@id': `${appUrl}/#software` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Arbor', item: appUrl },
        { '@type': 'ListItem', position: 2, name: 'Checks', item: `${appUrl}/checks` },
      ],
    },
  ],
}

export default function ChecksPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="inline-flex transition-opacity hover:opacity-85" aria-label="Arbor home">
            <Logo size="sm" showWordmark />
          </Link>
          <Link href="/login" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-12 px-4 py-12 sm:px-6 sm:py-16">
        <header className="space-y-4">
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Every check Arbor runs</h1>
          <p className="max-w-2xl leading-relaxed text-muted-foreground">
            Arbor runs {ruleCount} rule-based checks on a repository. No AI model decides a finding, so the same code and
            rules give the same result. Each finding shows its file, its line where one applies, and how confident the check is.
          </p>
          <nav aria-label="Check categories">
            <ul className="flex flex-wrap gap-2 text-sm">
              {RULE_CATALOG.map((group) => (
                <li key={group.category}>
                  <a href={`#${group.category}`} className="inline-flex rounded-md border border-border px-3 py-1.5 transition-colors hover:bg-muted">
                    {group.heading}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        {RULE_CATALOG.map((group) => (
          <section key={group.category} id={group.category} className="scroll-mt-24 space-y-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">{group.heading}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{group.summary}</p>
            </div>
            <ul className="divide-y divide-border border-y border-border">
              {group.rules.map((rule) => {
                const guidance = ruleGuidance(group.category, rule.id)
                return (
                  <li key={rule.id} className="space-y-2 py-5">
                    <h3 className="font-medium">{rule.title}</h3>
                    <p className="text-xs text-muted-foreground">
                      <code className="font-mono">{rule.id}</code>
                      {', '}
                      {rule.severity === 'varies' ? 'severity depends on the evidence' : rule.severity}
                      {group.category !== 'security' && `, ${guidance.confidence} confidence`}
                    </p>
                    <p className="text-sm leading-relaxed text-muted-foreground">{guidance.explanation}</p>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      <strong className="font-medium text-foreground">How to fix it:</strong> {guidance.recommendation}
                    </p>
                    {rule.id === 'secret-*' && (
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        <strong className="font-medium text-foreground">Detected formats:</strong> {SECRET_LABELS.join(', ')}.
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}

        <p className="text-sm leading-relaxed text-muted-foreground">
          Static checks can be wrong and cannot prove that code is safe. Suppress a finding from its report, or turn a rule
          off for the whole repository in <code className="font-mono">.arbor.json</code>.
        </p>
      </main>
      <LandingFooter />
    </div>
  )
}
