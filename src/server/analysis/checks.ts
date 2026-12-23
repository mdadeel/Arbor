import fs from 'node:fs'
import path from 'node:path'
import { readText } from './walk'
import type { Finding, ImportGraph, ProjectStructure, UnsafeCall } from './types'

interface SecretPattern {
  label: string
  re: RegExp
  /** Exact provider token formats are self-evidencing; name-based heuristics are not. */
  confidence: 'high' | 'medium' | 'low'
}

const SECRET_PATTERNS: SecretPattern[] = [
  // Exact provider formats — a match is strong evidence on its own.
  { label: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/g, confidence: 'high' },
  { label: 'Private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g, confidence: 'high' },
  { label: 'GitHub personal access token', re: /\bghp_[A-Za-z0-9]{36}\b/g, confidence: 'high' },
  { label: 'GitHub fine-grained token', re: /\bgithub_pat_[A-Za-z0-9_]{60,}\b/g, confidence: 'high' },
  { label: 'GitHub OAuth/server token', re: /\bgh[ousr]_[A-Za-z0-9]{36}\b/g, confidence: 'high' },
  { label: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, confidence: 'high' },
  { label: 'Slack webhook URL', re: /https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9_\/+-]{30,}/g, confidence: 'high' },
  { label: 'Stripe secret key', re: /\b[sr]k_live_[A-Za-z0-9]{20,}\b/g, confidence: 'high' },
  { label: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g, confidence: 'high' },
  { label: 'OpenAI API key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/g, confidence: 'high' },
  { label: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{32,}\b/g, confidence: 'high' },
  { label: 'npm access token', re: /\bnpm_[A-Za-z0-9]{36}\b/g, confidence: 'high' },
  { label: 'SendGrid API key', re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g, confidence: 'high' },
  { label: 'Twilio API key', re: /\bSK[0-9a-fA-F]{32}\b/g, confidence: 'high' },
  { label: 'JSON Web Token', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, confidence: 'high' },
  {
    label: 'Database URL with inline password',
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@\/"']+:[^\s:@\/"']+@/g,
    confidence: 'high',
  },
  // Name-based heuristics — weaker, and the dominant source of false positives.
  {
    label: 'Hardcoded credential',
    re: /(?:api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["']([^"']{16,})["']/gi,
    confidence: 'medium',
  },
  {
    label: 'Generic secret assignment',
    re: /(?:private[_-]?key|client[_-]?secret)\s*[:=]\s*["']([^"']{16,})["']/gi,
    confidence: 'medium',
  },
]

/** Shown on the public /checks page. */
export const SECRET_LABELS = SECRET_PATTERNS.map((pattern) => pattern.label)

/** Values that are obviously templates or URL paths, not live credentials. */
const PLACEHOLDER_RE = /replace[-_ ]?me|placeholder|example|your[-_]|change[-_ ]?me|dummy|sample|<[^>]+>|\$\{|process\.env|import\.meta|xxx+|\*{4,}|^[a-z_]+$|^\/[a-z_:/-]+$/i

/**
 * Paths whose credential-shaped strings are expected: fixtures, examples and the
 * `.env.example` template exist precisely to show the shape of a secret. A hit here
 * is reported, but never as critical — otherwise every well-documented repository
 * scores zero on security.
 */
const LOW_SIGNAL_PATH_RE =
  /(?:^|\/)(?:__tests__|__mocks__|__fixtures__|fixtures?|examples?|samples?|testdata|docs?)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)\.env\.(?:example|sample|template)$/i

function isLowSignalPath(relFile: string): boolean {
  return LOW_SIGNAL_PATH_RE.test(relFile)
}

/** Hosts that identify a local or compose-internal database, not a production one. */
const LOCAL_DB_HOST_RE = /@(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|host\.docker\.internal|postgres|postgresql|mysql|mariadb|mongo|mongodb|redis|db|database)(?::\d+)?(?:[\/?]|$)/i

/**
 * A connection string is only evidence of a leak when it points somewhere real with a
 * non-trivial password. `postgres://arbor:arbor@postgres:5432/arbor` in a compose file
 * is configuration, not a credential.
 */
function isDevConnectionString(match: string): boolean {
  if (LOCAL_DB_HOST_RE.test(match)) return true
  const credentials = match.slice(match.indexOf('//') + 2, match.lastIndexOf('@'))
  const separator = credentials.indexOf(':')
  if (separator < 0) return false
  const user = credentials.slice(0, separator)
  const password = credentials.slice(separator + 1)
  // Same value for both, or an obvious stand-in.
  return password === user || /^(?:pass(?:word)?|secret|root|admin|test|changeme|\d{1,6})$/i.test(password)
}

const UNSAFE_CALLS: Record<UnsafeCall['rule'], { title: string; detail: string }> = {
  'unsafe-eval': { title: 'Runtime value executed as code', detail: 'eval or the Function constructor receives a value that is not a constant.' },
  'unsafe-shell': { title: 'Shell command built from variables', detail: 'A child_process exec call runs a command assembled at runtime.' },
  'unsafe-sql': { title: 'SQL query built from variables', detail: 'A query method receives SQL assembled at runtime instead of bound parameters.' },
  'tls-unverified': { title: 'TLS certificate check turned off', detail: 'rejectUnauthorized is false, so the server certificate is not verified.' },
}

/** Tests and examples run no production traffic, so they are left out. */
export function unsafeCallFindings(calls: readonly UnsafeCall[], relFile: string): Finding[] {
  if (isLowSignalPath(relFile) || /(?:^|\/)(?:tests?|e2e|cypress)\//i.test(relFile)) return []
  return calls.map(({ rule, line, fromRequest }) => ({
    id: `${rule}-${relFile}-${line}`,
    ruleId: rule,
    category: 'security',
    severity: fromRequest ? 'critical' : 'warning',
    confidence: fromRequest ? 'high' : 'medium',
    title: fromRequest ? `${UNSAFE_CALLS[rule].title} (request input)` : UNSAFE_CALLS[rule].title,
    detail: fromRequest
      ? `${UNSAFE_CALLS[rule].detail} Request data appears directly in it.`
      : UNSAFE_CALLS[rule].detail,
    evidence: [`${relFile}:${line}`],
    file: relFile,
    line,
  }))
}

/** Per-file ceiling so one generated or minified file cannot flood the report. */
const MAX_SECRET_FINDINGS_PER_FILE = 20

export function scanSecrets(text: string, relFile: string): Finding[] {
  const findings: Finding[] = []
  const seen = new Set<string>()
  const lowSignal = isLowSignalPath(relFile)

  for (const pattern of SECRET_PATTERNS) {
    for (const match of text.matchAll(pattern.re)) {
      if (findings.length >= MAX_SECRET_FINDINGS_PER_FILE) return findings

      // Heuristic patterns capture the value; skip template placeholders.
      const captured = match[1]
      if (captured && PLACEHOLDER_RE.test(captured)) continue
      // A name-based guess inside a fixture or example is noise, not a finding.
      if (lowSignal && pattern.confidence !== 'high') continue
      if (pattern.label === 'Database URL with inline password' && isDevConnectionString(match[0])) continue

      const line = text.slice(0, match.index ?? 0).split('\n').length
      const key = `${pattern.label}:${line}`
      if (seen.has(key)) continue
      seen.add(key)

      const slug = pattern.label.replace(/\W+/g, '-').toLowerCase()
      const confidence = lowSignal ? 'low' : pattern.confidence
      findings.push({
        // Line-qualified so two hits in one repository never collide as one id.
        id: `secret-${slug}-${relFile}-${line}`,
        ruleId: `secret-${slug}`,
        category: 'security',
        // Only a high-confidence hit outside test/example paths is critical.
        severity: confidence === 'high' ? 'critical' : confidence === 'medium' ? 'warning' : 'info',
        title: `Possible ${pattern.label} committed`,
        detail:
          'A value matching this pattern was found in repository text. The scanner cannot tell whether it is live, revoked, or a test fixture.',
        explanation: `The line matches Arbor's ${pattern.label.toLowerCase()} signature. Exact token formats are stronger signals than generic variable-name patterns.`,
        impact:
          'If the value is active, repository access or another connected account may be exposed to anyone who can read the commit history.',
        recommendation:
          'Verify the value without copying it into tickets or logs. If real, revoke/rotate it, remove it from active code, and audit repository history and access.',
        confidence,
        evidence: [`${relFile}:${line}`],
        file: relFile,
        line,
      })
    }
  }
  return findings
}

/** Non-source text files worth scanning for credentials (source files are scanned inline). */
const SECRET_SCAN_EXT = new Set([
  // Config, infra and shell
  '.json', '.yml', '.yaml', '.toml', '.ini', '.cfg', '.conf', '.properties', '.xml',
  '.env', '.sh', '.bash', '.zsh', '.ps1', '.tf', '.tfvars', '.sql', '.txt',
  // Source in languages this engine cannot AST-parse. A credential committed in Go or
  // Python is exactly as exposed as one committed in TypeScript.
  '.py', '.go', '.rs', '.rb', '.php', '.java', '.kt', '.kts', '.cs', '.swift',
  '.c', '.h', '.cc', '.cpp', '.hpp', '.scala', '.ex', '.exs', '.dart', '.lua', '.pl',
])
const SECRET_SCAN_NAMES = new Set(['Dockerfile', 'Procfile', 'Makefile'])

export function isSecretScannableFile(file: string): boolean {
  const base = file.slice(file.lastIndexOf('/') + 1)
  if (SECRET_SCAN_NAMES.has(base)) return true
  if (base.startsWith('.env')) return true
  const dot = base.lastIndexOf('.')
  return dot > 0 && SECRET_SCAN_EXT.has(base.slice(dot).toLowerCase())
}

export const ENV_EXAMPLE_FILES = ['.env.example', '.env.sample', '.env.template'] as const

const PLATFORM_ENV_VARS = new Set([
  'NODE_ENV', 'MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL',
  'NEXT_RUNTIME', 'NEXT_PHASE', 'NEXT_TELEMETRY_DISABLED',
])

function isPlatformEnvVar(name: string): boolean {
  return PLATFORM_ENV_VARS.has(name) || name === 'VERCEL' || name.startsWith('VERCEL_')
}

export function envCheck(
  repoDir: string,
  sourceEnvVars: Set<string>
): { missingFromExample: string[]; hasExample: boolean } {
  const exampleKeys = new Set<string>()
  let hasExample = false
  for (const name of ENV_EXAMPLE_FILES) {
    const examplePath = path.join(repoDir, name)
    if (!fs.existsSync(examplePath)) continue
    hasExample = true
    const text = readText(examplePath)
    if (text == null) continue
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)=/)
      if (m) exampleKeys.add(m[1])
    }
  }
  if (sourceEnvVars.size === 0) {
    return { missingFromExample: [], hasExample }
  }
  const missing = [...sourceEnvVars]
    .filter((v) => !isPlatformEnvVar(v) && !exampleKeys.has(v))
    .sort()
  return { missingFromExample: missing, hasExample }
}

export function findCircularDeps(graph: ImportGraph): string[][] {
  const adj = new Map<string, string[]>()
  for (const n of graph.nodes) adj.set(n, [])
  for (const [a, b] of graph.edges) {
    adj.get(a)?.push(b)
  }

  const cycles: string[][] = []
  const stack: string[] = []
  const stacked = new Set<string>()
  const visited = new Set<string>()
  const seenCanonical = new Set<string>()

  const canonical = (cycle: string[]) =>
    [...cycle.slice(0, -1)].sort().join('->')

  // Iterative DFS with an explicit stack — a deep import chain (thousands of
  // modules) would overflow the call stack with a recursive visit().
  const visit = (root: string) => {
    if (visited.has(root)) return
    // Frames carry the node and a snapshot of its remaining edges so the
    // stack/unwind semantics match the recursive version exactly.
    const callStack: Array<{ node: string; edges: string[] }> = [{ node: root, edges: [...(adj.get(root) ?? [])] }]
    visited.add(root)
    stack.push(root)
    stacked.add(root)
    while (callStack.length > 0) {
      const frame = callStack[callStack.length - 1]
      const next = frame.edges.shift()
      if (next === undefined) {
        callStack.pop()
        stack.pop()
        stacked.delete(frame.node)
        continue
      }
      if (stacked.has(next)) {
        const start = stack.indexOf(next)
        const cycle = [...stack.slice(start), next]
        const key = canonical(cycle)
        if (!seenCanonical.has(key)) {
          seenCanonical.add(key)
          cycles.push(cycle)
        }
        continue
      }
      if (visited.has(next)) continue
      visited.add(next)
      stack.push(next)
      stacked.add(next)
      callStack.push({ node: next, edges: [...(adj.get(next) ?? [])] })
    }
  }

  for (const n of graph.nodes) visit(n)
  return cycles.slice(0, 10)
}

/**
 * Required by a framework or toolchain but never imported by application code, so an
 * import-graph scan can only ever report them as unused. Reporting them trains users
 * to ignore the whole check.
 */
const IMPLICIT_DEPS = new Set([
  'react-dom', 'postcss', 'autoprefixer', 'typescript', 'vite', 'tailwindcss',
  'prisma', '@prisma/client', 'eslint', 'prettier', 'jsdom', 'happy-dom',
  'ts-node', 'tslib', 'core-js', 'regenerator-runtime', 'sharp',
])

/**
 * Shorthand names tool configs use instead of the real package name: ESLint resolves
 * `extends: "next"` to `eslint-config-next`, `plugins: ["react"]` to
 * `eslint-plugin-react`, and Babel does the same for presets and plugins.
 */
function configShorthands(dependency: string): string[] {
  const forms: string[] = []
  const match = dependency.match(
    /^(@[^/]+\/)?(?:eslint-(?:config|plugin)|babel-(?:preset|plugin)|stylelint-(?:config|plugin)|postcss-plugin|remark-preset)-(.+)$/
  )
  if (match) forms.push(`${match[1] ?? ''}${match[2]}`)
  // `@scope/eslint-config` is referenced as just `@scope`.
  const scoped = dependency.match(/^(@[^/]+)\/(?:eslint-config|stylelint-config)$/)
  if (scoped) forms.push(scoped[1])
  return forms
}

export function detectUnusedDeps(
  repoDir: string,
  importSpecifiers: string[],
  readTextFile: (file: string) => string | null = readText
): string[] {
  let manifest: {
    dependencies?: Record<string, unknown>
    devDependencies?: Record<string, unknown>
    optionalDependencies?: Record<string, unknown>
    peerDependencies?: Record<string, unknown>
    scripts?: Record<string, unknown>
  }
  try {
    const packageText = readTextFile(path.join(repoDir, 'package.json'))
    if (!packageText) return []
    manifest = JSON.parse(packageText)
  } catch {
    return []
  }

  const dependencies = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
  ])
  const usedPackages = new Set<string>()

  for (const specifier of importSpecifiers) {
    if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('#')) continue
    if (/^(?:node:|[A-Za-z][A-Za-z0-9+.-]*:)/.test(specifier)) continue
    const parts = specifier.split('/')
    const packageName = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
    if (dependencies.has(packageName)) usedPackages.add(packageName)
  }

  // CLI-only dependencies are often referenced in scripts rather than imported.
  // Token equality avoids the old substring false positives (e.g. "react" in
  // "react-dom") while recognizing the common compiler/test command aliases.
  const scriptTokens = new Set(
    JSON.stringify(manifest.scripts ?? {}).match(/@?[A-Za-z0-9_.@/-]+/g) ?? []
  )
  const executableAliases: Record<string, string[]> = {
    typescript: ['tsc'],
    '@playwright/test': ['playwright'],
    'ts-node': ['ts-node'],
    'tailwindcss': ['tailwindcss'],
    'cross-env': ['cross-env'],
    'lint-staged': ['lint-staged'],
  }

  // Config-only dependencies are referenced by name in root config files rather
  // than imported by application source (e.g. postcss plugins, Tailwind, ESLint).
  // The rc names carry an optional extension: `.eslintrc.json` is the common spelling
  // and the previous pattern matched only the extensionless form, so it read nothing.
  const configFileRe =
    /^(?:\.(?:eslintrc|prettierrc|babelrc|stylelintrc)(?:\.(?:json|ya?ml|[cm]?js))?|.*\.config\.(?:[cm]?[jt]s|json)|tsconfig.*\.json)$/
  const configTokens = new Set<string>()
  try {
    for (const name of fs.readdirSync(repoDir)) {
      if (name === 'package.json' || name === 'package-lock.json' || !configFileRe.test(name)) continue
      const text = readTextFile(path.join(repoDir, name))
      if (!text) continue
      for (const match of text.matchAll(/@?[A-Za-z0-9_][\w.-]*(?:\/[\w.-]+)?/g)) {
        const token = match[0]
        configTokens.add(token)
        // `"extends": "next/core-web-vitals"` references the package root `next`.
        const root = token.startsWith('@')
          ? token.split('/').slice(0, 2).join('/')
          : token.split('/')[0]
        configTokens.add(root)
      }
    }
  } catch {
    // Unreadable directory: fall back to import/script evidence only.
  }

  return [...dependencies]
    .filter((dependency) => {
      if (dependency.startsWith('@types/')) return false
      if (IMPLICIT_DEPS.has(dependency)) return false
      if (usedPackages.has(dependency) || scriptTokens.has(dependency) || configTokens.has(dependency)) {
        return false
      }
      if ((executableAliases[dependency] ?? []).some((name) => scriptTokens.has(name))) return false
      // Config files reference these by shorthand, e.g. `eslint-config-next` as `next`.
      if (configShorthands(dependency).some((form) => configTokens.has(form) || scriptTokens.has(form))) {
        return false
      }
      return true
    })
    .sort()
}

/**
 * Exports the framework calls by convention. They are never statically imported, so
 * without this allowlist every Next.js route and page reports its whole public
 * contract as dead code.
 */
const FRAMEWORK_EXPORTS = new Set([
  // Next.js route handlers and segment config
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS',
  'metadata', 'generateMetadata', 'viewport', 'generateViewport',
  'dynamic', 'dynamicParams', 'revalidate', 'fetchCache', 'runtime',
  'preferredRegion', 'maxDuration', 'generateStaticParams', 'alt', 'size', 'contentType',
  'config', 'middleware', 'default',
  // SvelteKit / Nuxt / Remix / Astro conventions
  'load', 'actions', 'handle', 'prerender', 'ssr', 'csr', 'trailingSlash',
  'loader', 'action', 'headers', 'links', 'meta', 'ErrorBoundary',
  'getServerSideProps', 'getStaticProps', 'getStaticPaths',
])

/** Files whose exports are framework entry points rather than importable modules. */
const FRAMEWORK_FILE_RE = /(?:^|\/)(?:page|layout|route|loading|error|not-found|template|default|middleware|instrumentation|sitemap|robots|opengraph-image|icon|apple-icon|\+page|\+layout|\+server)\.[cm]?[jt]sx?$/

export function detectDeadExports(
  exportedByFile: Map<string, string[]>,
  importedNamesByTarget: ReadonlyMap<string, Iterable<string>>
): { file: string; name: string }[] {
  const dead: { file: string; name: string }[] = []
  for (const [file, names] of exportedByFile) {
    // A framework entry point's exports are called by the framework, not imported.
    if (FRAMEWORK_FILE_RE.test(file)) continue
    const used = new Set(importedNamesByTarget.get(file) ?? [])
    // Namespace/default-style wildcard imports keep every export reachable.
    if (used.has('*')) continue
    for (const name of names) {
      if (!name || name === 'default' || FRAMEWORK_EXPORTS.has(name)) continue
      if (!used.has(name)) dead.push({ file, name })
    }
  }
  return dead.slice(0, 20)
}

export function accessibilityFindings(text: string, relFile: string): Finding[] {
  if (isLowSignalPath(relFile)) return []
  const findings: Finding[] = []
  const lineAt = (index: number) => text.slice(0, index).split('\n').length

  for (const match of text.matchAll(/<img\b[^>]*>/gi)) {
    const element = match[0]
    if (/\balt\s*=|aria-hidden\s*=\s*["']true["']|role\s*=\s*["'](?:presentation|none)["']/i.test(element)) continue
    const line = lineAt(match.index ?? 0)
    findings.push({
      id: `a11y-img-alt-${relFile}-${line}`,
      ruleId: 'a11y-img-alt',
      category: 'accessibility',
      severity: 'warning',
      title: 'Image may be missing alternative text',
      detail: `${relFile}:${line} contains an <img> element without an alt attribute.`,
      file: relFile,
      line,
      evidence: [`${relFile}:${line}`],
      confidence: 'high',
    })
    if (findings.length >= 10) break
  }

  if (findings.length < 10) {
    for (const match of text.matchAll(/<button\b[^>]*>[\s\S]*?<\/button\s*>/gi)) {
      const element = match[0]
      const openingTag = element.slice(0, element.indexOf('>') + 1)
      const inner = element.slice(openingTag.length, element.lastIndexOf('</button'))
      const visibleText = inner
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<[^>]*>/g, ' ')
        // Comments and icon-only branches ({open ? <X /> : <Menu />}) hold no text; any other expression may.
        .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}|\{[^{}]*(?:&&|\?\s*:)\s*\}/g, ' ')
        .replace(/&(?:nbsp|#\d+|#x[\da-f]+|amp|lt|gt);/gi, ' ')
        .trim()
      if (visibleText || /\b(?:aria-label|aria-labelledby|title)\s*=/.test(element)) continue
      const line = lineAt(match.index ?? 0)
      findings.push({
        id: `a11y-button-name-${relFile}-${line}`,
        ruleId: 'a11y-button-name',
        category: 'accessibility',
        severity: 'warning',
        title: 'Button may not have an accessible name',
        detail: `${relFile}:${line} contains an icon-only or empty button without a detectable accessible-name attribute.`,
        file: relFile,
        line,
        evidence: [`${relFile}:${line}`],
        confidence: 'low',
      })
      if (findings.length >= 10) break
    }
  }

  return findings
}

export function structureFindings(structure: ProjectStructure): Finding[] {
  const findings: Finding[] = []
  if (structure.fileCount === 0) return findings

  if (structure.avgFileLines > 150) {
    findings.push({
      id: 'avg-file-lines',
      category: 'techDebt',
      severity: 'warning',
      title: 'Files are long on average',
      detail: `Average ${structure.avgFileLines} non-empty lines per file; aim under ~150 for maintainability.`,
      count: structure.avgFileLines,
    })
  }
  for (const h of structure.hugeFiles.slice(0, 5)) {
    findings.push({
      id: `huge-file-${h.file}`,
      category: 'techDebt',
      severity: 'warning',
      title: 'Large source file',
      detail: `${h.file} has ${h.lines} non-empty lines. This is a maintainability hint, not a runtime-performance or correctness defect.`,
      file: h.file,
      count: h.lines,
    })
  }
  const topDirs = structure.topLevelDirs.join(', ')
  if (structure.topLevelDirs.length > 12) {
    findings.push({
      id: 'many-top-dirs',
      category: 'structure',
      severity: 'info',
      title: 'Flat/messy top-level layout',
      detail: `${structure.topLevelDirs.length} top-level directories (${topDirs}).`,
    })
  }
  if (!structure.entryPoints.length && structure.fileCount > 5) {
    findings.push({
      id: 'no-entrypoint',
      category: 'structure',
      severity: 'warning',
      title: 'No obvious entry point detected',
      detail: 'No package.json, next.config, or main source entry found.',
    })
  }
  if (!structure.configFiles.length) {
    findings.push({
      id: 'no-config',
      category: 'structure',
      severity: 'warning',
      title: 'No config files found',
      detail: 'No tsconfig, next/vite config, eslint, or format config detected.',
    })
  }
  return findings
}

export function perfFindings(metrics: {
  reactFiles: number
  clientFiles: number
  imgTags: number
  nextImage: boolean
}): Finding[] {
  const findings: Finding[] = []
  const clientRatio = metrics.reactFiles ? metrics.clientFiles / metrics.reactFiles : 0
  if (metrics.reactFiles > 0 && clientRatio > 0.5) {
    findings.push({
      id: 'client-heavy',
      category: 'performance',
      severity: 'warning',
      title: 'Heavy client-component usage',
      detail: `${Math.round(clientRatio * 100)}% of React files are "use client"; prefer server components where possible.`,
      count: Math.round(clientRatio * 100),
    })
  }
  if (metrics.imgTags > 0 && metrics.nextImage) {
    findings.push({
      id: 'next-image-mixed',
      category: 'performance',
      severity: 'warning',
      title: 'Both next/image and raw <img> tags',
      detail: `${metrics.imgTags} raw <img> tags found though next/image is available; they skip optimization.`,
      count: metrics.imgTags,
    })
  }
  if (metrics.imgTags > 0 && !metrics.nextImage) {
    findings.push({
      id: 'raw-img',
      category: 'performance',
      severity: 'info',
      title: 'Raw <img> tags used',
      detail: `${metrics.imgTags} raw <img> tags; consider using an optimized image component or loading="lazy".`,
      count: metrics.imgTags,
    })
  }
  return findings
}

export function docFindings(
  readmeExists: boolean,
  commentRatio: number,
  jsdocCount: number
): Finding[] {
  const findings: Finding[] = []
  if (!readmeExists) {
    findings.push({
      id: 'no-readme',
      category: 'documentation',
      severity: 'warning',
      title: 'No README.md',
      detail: 'A README is the first stop for anyone onboarding the project.',
    })
  }
  if (commentRatio < 0.05 && commentRatio > 0) {
    findings.push({
      id: 'low-comments',
      category: 'documentation',
      severity: 'info',
      title: 'Very few comments',
      detail: `${Math.round(commentRatio * 100)}% of lines are comments.`,
    })
  }
  if (jsdocCount === 0 && commentRatio === 0) {
    findings.push({
      id: 'no-comments',
      category: 'documentation',
      severity: 'info',
      title: 'No comments or docstrings',
      detail: 'Zero comment lines across the codebase.',
    })
  }
  return findings
}