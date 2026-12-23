import type { Metadata } from 'next'
import { LegalDocument, type LegalSection } from '@/components/marketing/legal-document'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How Arbor handles your GitHub account data, repository analysis results, and temporary working copies.',
  alternates: { canonical: '/privacy' },
}

const sections: LegalSection[] = [
  {
    id: 'scope',
    heading: 'What this policy covers',
    paragraphs: [
      'This policy explains what Arbor collects when you use the Arbor website and analysis service, how that data is used, and the choices you have. It does not cover third-party services you choose to connect, such as GitHub, which has its own privacy policy.',
    ],
  },
  {
    id: 'collected',
    heading: 'Information we collect',
    paragraphs: ['Depending on how you use Arbor, we store:'],
    items: [
      'Account details returned by GitHub when you sign in: username, display name, email address, avatar, and GitHub account ID.',
      'GitHub access granted through the Arbor GitHub App. You choose the repositories, and can change or remove access on GitHub at any time. Access tokens expire after 8 hours and are renewed with a refresh token; both are encrypted at rest with AES-256-GCM.',
      'Repository metadata: repository name, URL, default branch, visibility, and the projects you connect.',
      'Analysis results: scores, module structure, import relationships, and findings with file paths and line numbers.',
      'Environment documentation status: variable names referenced by source code and whether they appear in your env example file. Arbor does not store environment variable values.',
      'Optional AI advisor settings: the provider, model, an encrypted API key you choose to save, and cached AI suggestions linked to your report. AI API keys are encrypted at rest with AES-256-GCM and are never shown again after saving.',
      'Dependency vulnerability lookups: package names and versions from your npm lockfile (`package-lock.json` or `npm-shrinkwrap.json`), sent to OSV.dev during hosted analysis to check for published advisories. No source code is sent for this lookup.',
      'Churn hotspot metrics: per-file commit counts, changed-line counts, and complexity scores derived from up to 100 recent commits in the temporary clone. Git history is processed locally on the analysis server and deleted with the working copy; only derived hotspot scores are stored.',
      'Optional public score badge: if you embed the badge snippet, the latest completed overall score for that project (or an n/a badge) is publicly readable at `/api/badge/<projectId>`. Private repositories always show n/a. No findings, file paths, or other report contents are exposed.',
      'Optional public share links: if you create a share link for a completed report, a read-only snapshot (project name, repository name, branch/commit, scores, key metrics, detected stack, and findings with file paths and line numbers; suppressed findings omitted) is publicly readable at `/share/<token>` until you revoke it. The random capability token is stored only as a SHA-256 hash, the page is marked noindex, and your account details and source files are not included.',
      'Pull request check data: GitHub sends Arbor `pull_request` webhook events for the repositories you gave it access to, containing repository name, PR number, branch names, and commit SHAs. Arbor ignores them unless you turn on PR checks for the project; then it scans the pull request and posts an `arbor/code-health` commit status back to GitHub. Webhook payloads are verified with HMAC-SHA256 and are not stored as raw deliveries; derived analysis results are stored with the project report.',
      'Pull request, check, and workflow data: when you open the Pull requests tab, Arbor reads it from GitHub with your token, shows it to you, and does not store it.',
      'Scheduled re-scan settings: whether scheduled scans are enabled, the chosen cadence, and the next and last scheduled scan times for each project.',
    ],
  },
  {
    id: 'working-copies',
    heading: 'Temporary working copies',
    paragraphs: [
      'To analyze a repository, Arbor clones it into temporary storage on the analysis server. The working copy is deleted when processing finishes, whether it succeeds or fails. Stored reports contain derived results, such as scores, structure, and findings, rather than complete source files.',
    ],
  },
  {
    id: 'use',
    heading: 'How we use information',
    paragraphs: [
      'We use this information to run analyses, show reports to you, keep accounts secure, and respond to support requests. We do not sell personal information, and we do not use repository content to train AI models. The audit engine is rule-based and does not send source code to an AI service. If you choose to use the optional AI advisor with your own OpenAI or Anthropic API key, Arbor sends only finding metadata (rule, category, severity, title, detail, file, recommendation) or report summaries (scores, selected metrics, top finding metadata) to your selected provider so it can return advisory suggestions. No source code or evidence values are sent, and AI output never changes scores, findings, or exports.',
    ],
  },
  {
    id: 'sharing',
    heading: 'Who we share information with',
    paragraphs: [
      'We share information only with service providers that run Arbor for us, such as hosting and database infrastructure, and with GitHub to read the repositories you authorize. During hosted analysis, locked npm package names and versions are sent to OSV.dev (operated by Google) to look up published vulnerability advisories. If you enable the optional AI advisor, finding metadata or report summaries are sent to the AI provider you select (OpenAI or Anthropic) under your own API key. If you use the optional score badge, the latest overall score for that project is publicly served at the badge URL. If you create an optional share link, the report snapshot described above is publicly served at that link until you revoke it. If you enable PR checks, Arbor creates a repository webhook in your GitHub repository and posts commit statuses with a score summary back to GitHub. When you choose to merge or update a pull request, re-run failed jobs, or create an issue from a finding, Arbor sends that request to GitHub as you; an issue includes the finding’s title, explanation, file path, and suggested fix, and is visible to everyone who can see the repository. We may also disclose information when required by law.',
    ],
  },
  {
    id: 'retention',
    heading: 'How long we keep information',
    paragraphs: [
      'Working copies are deleted when each analysis finishes. Account data, projects, and reports are kept while your account is active. To request deletion of your data, use the contact process described below.',
    ],
  },
  {
    id: 'choices',
    heading: 'Your choices',
    paragraphs: [
      'You can revoke Arbor’s GitHub access at any time from your GitHub settings under Applications. You can revoke any public share link from the report at any time, which immediately disables the link. To request access to, correction of, or deletion of your data, open an issue at github.com/mdadeel/Arbor/issues and label it as a privacy request. Do not include personal data, tokens, or secrets in the public issue; we will follow up through GitHub.',
    ],
  },
  {
    id: 'security',
    heading: 'Security',
    paragraphs: [
      'We encrypt stored GitHub tokens and optional AI API keys with AES-256-GCM, restrict access to project data to the account that owns it, and rate-limit analysis and AI advisor requests. No online service can guarantee absolute security, so please protect your GitHub account with strong authentication.',
    ],
  },
  {
    id: 'changes',
    heading: 'Changes to this policy',
    paragraphs: [
      'When we change this policy, we will update the effective date at the top of this page. Material changes will be announced in the product.',
    ],
  },
]

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      intro="This page explains what Arbor stores when you connect GitHub repositories and how analysis works with temporary working copies."
      sections={sections}
    />
  )
}
