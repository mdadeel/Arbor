import Link from 'next/link'
import { FindingItem, type FindingData } from '@/components/dashboard/finding-item'
import { ScoreList } from '@/components/dashboard/score-list'
import { reportVerdict, type AuditScores } from '@/lib/report-verdict'

const SAMPLE_SCORES: AuditScores = {
  overall: 74,
  security: 52,
  architecture: 78,
  techDebt: 71,
  performance: 88,
  documentation: 82,
  designSystem: 80,
}

const SAMPLE_FINDINGS: Array<{ finding: FindingData; effort: string }> = [
  {
    effort: 'Under 2 hours',
    finding: {
      id: 'sample-token',
      ruleId: 'secret-github-token',
      category: 'security',
      severity: 'critical',
      title: 'Possible GitHub token committed',
      detail: 'A string in this file matches the format of a GitHub token.',
      recommendation: 'Revoke the token on GitHub, move the new one to an environment variable, then remove it from the file.',
      confidence: 'high',
      file: 'scripts/release.ts',
      line: 14,
    },
  },
  {
    effort: 'Half a day to 2 days',
    finding: {
      id: 'sample-cycle',
      ruleId: 'circular-dependencies',
      category: 'structure',
      severity: 'warning',
      title: 'Orders and billing import each other',
      detail: 'Neither module can be changed, tested or loaded without the other.',
      recommendation: 'Move the shared invoice types into a third module that both import.',
      confidence: 'high',
      file: 'src/orders/create.ts',
    },
  },
]

export function ExampleReport() {
  const verdict = reportVerdict(SAMPLE_SCORES, 1, 1)
  return (
    <section id="health" aria-labelledby="report-heading" className="mx-auto max-w-6xl scroll-mt-24 px-4 sm:px-6">
      <div className="max-w-2xl space-y-3">
        <h2 id="report-heading" className="text-balance text-3xl font-semibold tracking-tight">
          The report starts with what to fix
        </h2>
        <p className="leading-relaxed text-muted-foreground">
          One verdict, six scores, then a short list in priority order. Everything else stays closed until you open it. This
          example uses made-up data.
        </p>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14">
        <div className="space-y-2">
          <h3 className="text-xl font-semibold tracking-tight">{verdict.title}</h3>
          <p className="max-w-md leading-relaxed text-muted-foreground">{verdict.detail}</p>
        </div>
        <ScoreList scores={SAMPLE_SCORES} criticalSecurityCount={1} />
      </div>
      <div className="mt-10 divide-y divide-border/70 border-y border-border/70">
        {SAMPLE_FINDINGS.map(({ finding, effort }) => (
          <FindingItem key={finding.id} finding={finding} effort={effort} />
        ))}
      </div>
    </section>
  )
}

/** Also the source of the HowTo structured data in lib/seo-jsonld.ts. */
export const howItWorksSteps = [
  { number: '1', title: 'Connect a repository', body: 'Sign in with GitHub and choose which repositories Arbor may read. There is nothing to install and no workflow file to add.' },
  { number: '2', title: 'Run a scan', body: 'Arbor makes a temporary copy, reads the code without running it, and shows the step it is on. You can close the page.' },
  { number: '3', title: 'Work through the list', body: 'Each finding names the file, the reason and the fix. Copy it as a prompt for your own AI tool, or open a GitHub issue.' },
]

const AFTER_FIRST_SCAN = [
  ['See what changed', 'Each new scan shows which findings appeared, which went away, and how every score moved.'],
  ['Check pull requests', 'Post a pass or fail status on each pull request before it merges.'],
  ['Scan on a schedule', 'Daily or weekly, without anyone pressing a button.'],
  ['Share or export', 'Send a read-only link, or download Markdown, JSON or SARIF.'],
]

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="mx-auto max-w-6xl scroll-mt-24 px-4 sm:px-6">
      <h2 id="how-heading" className="text-3xl font-semibold tracking-tight">
        How it works
      </h2>
      <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
        {howItWorksSteps.map(({ number, title, body }) => (
          <li key={number}>
            <h3 className="font-semibold">
              {number}. {title}
            </h3>
            <p className="mt-2 leading-relaxed text-muted-foreground">{body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-14 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14">
        <h3 className="text-xl font-semibold tracking-tight">After the first scan</h3>
        <FactList facts={AFTER_FIRST_SCAN} />
      </div>
    </section>
  )
}

const CODE_FACTS = [
  ['The copy', 'Deleted when the scan ends, whether it worked or not. Your code is never run.'],
  ['What is saved', 'Scores, structure and where each finding is. Not your source files, and never the value of a leaked secret.'],
  ['Who can see it', 'Only the account that connected the repository, unless you create a share link. You can revoke a link at any time.'],
  ['AI', 'Not used to find or score anything. Fix suggestions are optional, use your own key, and never send source code.'],
]

export function CodeHandling() {
  return (
    <section
      id="security"
      aria-labelledby="security-heading"
      className="mx-auto grid max-w-6xl scroll-mt-24 gap-6 px-4 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14"
    >
      <div className="space-y-3">
        <h2 id="security-heading" className="text-balance text-3xl font-semibold tracking-tight">
          What happens to your code
        </h2>
        <p className="text-muted-foreground">
          The{' '}
          <Link href="/privacy" className="text-foreground underline underline-offset-4 hover:text-primary">
            privacy policy
          </Link>{' '}
          has the details.
        </p>
      </div>
      <FactList facts={CODE_FACTS} />
    </section>
  )
}

function FactList({ facts }: { facts: string[][] }) {
  return (
    <dl className="divide-y divide-border/70 border-y border-border/70">
      {facts.map(([term, detail]) => (
        <div key={term} className="gap-6 py-4 sm:flex">
          <dt className="w-40 shrink-0 font-medium">{term}</dt>
          <dd className="leading-relaxed text-muted-foreground">{detail}</dd>
        </div>
      ))}
    </dl>
  )
}
