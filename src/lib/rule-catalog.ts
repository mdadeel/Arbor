import type { FindingCategory, FindingSeverity } from '@/server/analysis/types'

export interface RuleEntry {
  id: string
  title: string
  severity: FindingSeverity | 'varies'
}

/**
 * Every rule Arbor reports, for the public /checks page.
 * `rule-catalog.test.ts` fails when an engine rule is missing here.
 */
export const RULE_CATALOG: { category: FindingCategory; heading: string; summary: string; rules: RuleEntry[] }[] = [
  {
    category: 'security',
    heading: 'Security',
    summary: 'Committed credentials, code that runs untrusted text, and npm packages with published vulnerabilities.',
    rules: [
      { id: 'secret-*', title: 'Credential committed to the repository', severity: 'varies' },
      { id: 'unsafe-eval', title: 'Runtime value executed as code', severity: 'varies' },
      { id: 'unsafe-shell', title: 'Shell command built from variables', severity: 'varies' },
      { id: 'unsafe-sql', title: 'SQL query built from variables', severity: 'varies' },
      { id: 'tls-unverified', title: 'TLS certificate check turned off', severity: 'warning' },
      { id: 'dependency-advisory', title: 'Installed npm package has a published advisory', severity: 'varies' },
    ],
  },
  {
    category: 'techDebt',
    heading: 'Tech debt',
    summary: 'Code that makes the next change slower or riskier.',
    rules: [
      { id: 'circular-dep', title: 'Circular dependency between modules', severity: 'warning' },
      { id: 'hotspot-churn-complexity', title: 'Complex file that changes often', severity: 'varies' },
      { id: 'huge-file-*', title: 'Large source file', severity: 'warning' },
      { id: 'avg-file-lines', title: 'Files are long on average', severity: 'warning' },
      { id: 'any-types', title: 'Explicit any types', severity: 'varies' },
      { id: 'dead-exports', title: 'Export not found in any import', severity: 'info' },
      { id: 'unused-deps', title: 'Possibly unused dependency', severity: 'info' },
      { id: 'console-logs', title: 'console.log left in source', severity: 'info' },
    ],
  },
  {
    category: 'accessibility',
    heading: 'Accessibility',
    summary: 'Markup that assistive technology cannot describe.',
    rules: [
      { id: 'a11y-img-alt', title: 'Image without alternative text', severity: 'warning' },
      { id: 'a11y-button-name', title: 'Button without an accessible name', severity: 'warning' },
    ],
  },
  {
    category: 'performance',
    heading: 'Performance',
    summary: 'Source patterns that often cost load or render time.',
    rules: [
      { id: 'client-heavy', title: 'Most React files are client components', severity: 'warning' },
      { id: 'next-image-mixed', title: 'Both next/image and raw img tags', severity: 'warning' },
      { id: 'raw-img', title: 'Raw img tags', severity: 'info' },
    ],
  },
  {
    category: 'environment',
    heading: 'Environment',
    summary: 'Configuration a new contributor would have to guess.',
    rules: [
      { id: 'env-docs', title: 'Environment variable missing from the example file', severity: 'warning' },
      { id: 'no-env-example', title: 'No .env.example file', severity: 'warning' },
    ],
  },
  {
    category: 'structure',
    heading: 'Structure',
    summary: 'Repository layout that is hard to navigate.',
    rules: [
      { id: 'no-entrypoint', title: 'No obvious entry point', severity: 'warning' },
      { id: 'no-config', title: 'No config files', severity: 'warning' },
      { id: 'many-top-dirs', title: 'Many top-level directories', severity: 'info' },
      { id: 'structure-hint', title: 'Many large files', severity: 'info' },
    ],
  },
  {
    category: 'documentation',
    heading: 'Documentation',
    summary: 'Missing context for the next reader.',
    rules: [
      { id: 'no-readme', title: 'No README', severity: 'warning' },
      { id: 'low-comments', title: 'Very few comments', severity: 'info' },
      { id: 'no-comments', title: 'No comments or docstrings', severity: 'info' },
    ],
  },
  {
    category: 'designSystem',
    heading: 'Design system',
    summary: 'Checked only when the repository has UI components.',
    rules: [
      { id: 'hardcoded-colors', title: 'Hardcoded colors in components', severity: 'warning' },
      { id: 'no-design-tokens', title: 'No design tokens', severity: 'warning' },
      { id: 'no-component-pattern', title: 'No consistent variant pattern', severity: 'info' },
      { id: 'split-component-dirs', title: 'Components spread over several directories', severity: 'info' },
    ],
  },
  {
    category: 'analysis',
    heading: 'Scan coverage',
    summary: 'What the scan could not inspect, so a missing finding is never mistaken for a pass.',
    rules: [
      { id: 'analysis-coverage', title: 'Part of the repository was not inspected', severity: 'varies' },
      { id: 'dependency-scan-unavailable', title: 'Advisory lookup failed', severity: 'warning' },
      { id: 'dependency-scan-truncated', title: 'Lockfile exceeded the lookup limit', severity: 'info' },
      { id: 'arbor-config-invalid', title: '.arbor.json could not be read', severity: 'warning' },
    ],
  },
]
