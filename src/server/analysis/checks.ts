import fs from 'node:fs'
import path from 'node:path'
import { readText } from './walk'
import type { Finding, ImportGraph, ProjectStructure } from './types'

const SECRET_PATTERNS: [string, RegExp][] = [
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['GitHub token', /\bghp_[A-Za-z0-9]{36}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  [
    'Hardcoded credential',
    /(?:api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["'][^"']{16,}["']/i,
  ],
  ['Generic secret assignment',
    /(?:private[_-]?key|client[_-]?secret)\s*[:=]\s*["'][^"']{16,}["']/i,
  ],
]

export function scanSecrets(text: string, relFile: string): Finding[] {
  const findings: Finding[] = []
  for (const [label, re] of SECRET_PATTERNS) {
    const match = text.match(re)
    if (match) {
      const line = text.slice(0, match.index).split('\n').length
      findings.push({
        id: `secret-${label.replace(/\W+/g, '-').toLowerCase()}`,
        category: 'security',
        severity: 'critical',
        title: `Possible ${label} committed`,
        detail:
          'A value matching this pattern was found in source text. The scanner cannot tell whether it is live, revoked, or a test fixture.',
        explanation: `The line matches Arbor’s ${label.toLowerCase()} signature. Exact token formats are stronger signals than generic variable-name patterns.`,
        impact: 'If the value is active, repository access or another connected account may be exposed to anyone who can read the commit history.',
        recommendation: 'Verify the value without copying it into tickets or logs. If real, revoke/rotate it, remove it from active code, and audit repository history and access.',
        confidence: label === 'Hardcoded credential' || label === 'Generic secret assignment' ? 'medium' : 'high',
        evidence: [`${relFile}:${line}`],
        file: relFile,
        line,
      })
    }
  }
  return findings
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
  const configFileRe = /^(?:\.(?:eslintrc|prettierrc|babelrc)|.*\.config\.(?:[cm]?[jt]s|json)|tsconfig.*\.json)$/
  const configTokens = new Set<string>()
  try {
    for (const name of fs.readdirSync(repoDir)) {
      if (name === 'package.json' || name === 'package-lock.json' || !configFileRe.test(name)) continue
      const text = readTextFile(path.join(repoDir, name))
      if (!text) continue
      for (const match of text.matchAll(/@?[A-Za-z0-9_][\w.-]*(?:\/[\w.-]+)?/g)) {
        configTokens.add(match[0])
      }
    }
  } catch {
    // Unreadable directory: fall back to import/script evidence only.
  }

  return [...dependencies]
    .filter((dependency) => {
      if (dependency.startsWith('@types/')) return false
      if (usedPackages.has(dependency) || scriptTokens.has(dependency) || configTokens.has(dependency)) {
        return false
      }
      if ((executableAliases[dependency] ?? []).some((name) => scriptTokens.has(name))) return false
      return true
    })
    .sort()
}

export function detectDeadExports(
  exportedByFile: Map<string, string[]>,
  importedNamesByTarget: ReadonlyMap<string, Iterable<string>>
): { file: string; name: string }[] {
  const dead: { file: string; name: string }[] = []
  for (const [file, names] of exportedByFile) {
    const used = new Set(importedNamesByTarget.get(file) ?? [])
    // Namespace/default-style wildcard imports keep every export reachable.
    if (used.has('*')) continue
    for (const name of names) {
      if (name && name !== 'default' && !used.has(name)) dead.push({ file, name })
    }
  }
  return dead.slice(0, 20)
}

export function accessibilityFindings(text: string, relFile: string): Finding[] {
  const findings: Finding[] = []
  const lineAt = (index: number) => text.slice(0, index).split('\n').length

  for (const match of text.matchAll(/<img\b[^>]*>/gi)) {
    const element = match[0]
    if (/\balt\s*=|aria-hidden\s*=\s*["']true["']|role\s*=\s*["'](?:presentation|none)["']/i.test(element)) continue
    const line = lineAt(match.index ?? 0)
    findings.push({
      id: `a11y-img-alt-${line}`,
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
        .replace(/\{[^{}]*\}/g, ' ')
        .replace(/&(?:nbsp|#\d+|#x[\da-f]+|amp|lt|gt);/gi, ' ')
        .trim()
      if (visibleText || /\b(?:aria-label|aria-labelledby|title)\s*=/.test(element)) continue
      const line = lineAt(match.index ?? 0)
      findings.push({
        id: `a11y-button-name-${line}`,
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