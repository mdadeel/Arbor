import * as fs from 'node:fs'
import * as path from 'node:path'
import type { FileAnalysis } from './ast'

/**
 * Lightweight, dependency-free structural analysis for Python and Go.
 * These are not full parsers: they extract imports, functions, branching
 * complexity, environment variables and log calls so non-JS repositories get
 * meaningful coverage without native tree-sitter bindings.
 */

const PYTHON_EXT = '.py'
const GO_EXT = '.go'

export function isPythonFile(file: string): boolean {
  return path.extname(file).toLowerCase() === PYTHON_EXT
}

export function isGoFile(file: string): boolean {
  return path.extname(file).toLowerCase() === GO_EXT
}

export function isStructuredLanguageFile(file: string): boolean {
  return isPythonFile(file) || isGoFile(file)
}

function emptyAnalysis(): FileAnalysis {
  return {
    imports: [],
    exportedNames: [],
    hasDefaultExport: false,
    components: 0,
    hooks: 0,
    anyTypes: 0,
    consoleLogs: 0,
    nextImageImports: false,
    processEnv: [],
    clientDirective: false,
    isReactFile: false,
    localTargets: [],
    importedSymbols: [],
    importedNamesByTarget: {},
    cyclomaticComplexity: 0,
    functionCount: 0,
    unsafeCalls: [],
    parseFailed: false,
  }
}

function rel(repoDir: string, file: string): string {
  return path.relative(repoDir, file).split(path.sep).join('/')
}

function resolvePythonLocalTarget(
  repoDir: string,
  file: string,
  spec: string
): string | null {
  const dots = spec.match(/^\.+/)?.[0].length ?? 0
  if (dots === 0) return null

  let base = path.dirname(file)
  for (let i = 1; i < dots; i++) {
    const parent = path.dirname(base)
    if (parent === base) return null
    base = parent
  }
  const remainder = spec.slice(dots).replace(/\./g, path.sep)
  const candidates = remainder
    ? [base + path.sep + remainder + PYTHON_EXT, path.join(base, remainder, '__init__.py')]
    : [path.join(base, '__init__.py')]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return rel(repoDir, candidate)
    }
  }
  return null
}

export function parsePythonFile(
  file: string,
  text: string,
  repoDir: string
): FileAnalysis {
  const result = emptyAnalysis()
  const imports = new Set<string>()
  const env = new Set<string>()
  const localTargets = new Set<string>()

  let functionCount = 0
  let complexity = 1
  let consoleLogs = 0

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripPythonComment(rawLine)
    if (!line.trim()) continue

    const importMatch = line.match(/^\s*import\s+(.+)$/)
    if (importMatch) {
      for (const part of importMatch[1].split(',')) {
        const moduleName = part.trim().split(/\s+as\s+/)[0]?.split('.')[0]
        if (moduleName && /^[A-Za-z_]\w*$/.test(moduleName)) imports.add(moduleName)
      }
    }
    const fromMatch = line.match(/^\s*from\s+(\.*[A-Za-z_][\w.]*)\s+import\s+/)
    if (fromMatch) {
      const spec = fromMatch[1]
      if (spec.startsWith('.')) {
        const resolved = resolvePythonLocalTarget(repoDir, file, spec)
        if (resolved) {
          localTargets.add(resolved)
          result.importedNamesByTarget[resolved] = ['*']
        }
      } else {
        imports.add(spec.split('.')[0])
      }
    }

    if (/^\s*(?:async\s+)?def\s+\w+/.test(line)) functionCount++
    consoleLogs += (line.match(/\bprint\s*\(/g) ?? []).length

    if (/^\s*(?:if|elif|for|while|except|case)\b/.test(line)) complexity++
    complexity += (line.match(/(?:^|[^A-Za-z0-9_])(?:and|or)(?![A-Za-z0-9_])/g) ?? []).length
  }

  for (const match of text.matchAll(
    /\bos\.(?:environ\.get|getenv)\s*\(\s*['"]([A-Z0-9_]+)['"]/g
  )) {
    env.add(match[1])
  }
  for (const match of text.matchAll(
    /\bos\.environ\s*\[\s*['"]([A-Z0-9_]+)['"]\s*\]/g
  )) {
    env.add(match[1])
  }

  result.imports = [...imports]
  result.localTargets = [...localTargets]
  result.processEnv = [...env]
  result.functionCount = functionCount
  result.cyclomaticComplexity = complexity
  result.consoleLogs = consoleLogs
  return result
}

/** Removes a trailing `#` comment without touching `#` inside string literals. */
function stripPythonComment(line: string): string {
  let quote: string | null = null
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '#') {
      return line.slice(0, i)
    }
  }
  return line
}

/** Removes a trailing `//` comment without touching `//` inside string literals. */
function stripGoComment(line: string): string {
  let quote: string | null = null
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (ch === '\\' && quote !== '`') i++
      else if (ch === quote) quote = null
    } else if (ch === '"' || ch === '`' || ch === "'") {
      quote = ch
    } else if (ch === '/' && line[i + 1] === '/') {
      return line.slice(0, i)
    }
  }
  return line
}

export function parseGoFile(file: string, text: string, repoDir: string): FileAnalysis {
  void file
  void repoDir
  const result = emptyAnalysis()
  const imports = new Set<string>()
  const env = new Set<string>()

  let functionCount = 0
  let complexity = 1
  let consoleLogs = 0
  let inImportBlock = false

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripGoComment(rawLine)
    if (!line.trim()) continue

    if (inImportBlock) {
      if (/^\s*\)/.test(line)) {
        inImportBlock = false
      } else {
        const spec = line.match(/(?:^|\s)(?:[A-Za-z_]\w*\s+)?["`]([^"`]+)["`]/)
        if (spec) imports.add(spec[1])
      }
    } else {
      const single = line.match(/^\s*import\s+(?:[A-Za-z_]\w*\s+)?["`]([^"`]+)["`]/)
      if (single) {
        imports.add(single[1])
      } else if (/^\s*import\s*\(/.test(line)) {
        inImportBlock = !/\)/.test(line.slice(line.indexOf('(') + 1))
      }
    }

    if (/^\s*func\b/.test(line)) functionCount++
    consoleLogs += (line.match(/\bfmt\.Print(?:f|ln)?\s*\(/g) ?? []).length

    if (/\b(?:if|for|case)\b/.test(line)) complexity++
    complexity += (line.match(/&&|\|\|/g) ?? []).length
  }

  for (const match of text.matchAll(/\bos\.(?:Getenv|LookupEnv)\s*\(\s*["`]([A-Z0-9_]+)["`]\s*\)/g)) {
    env.add(match[1])
  }

  result.imports = [...imports]
  result.processEnv = [...env]
  result.functionCount = functionCount
  result.cyclomaticComplexity = complexity
  result.consoleLogs = consoleLogs
  return result
}

export function parseStructuredLanguageFile(
  file: string,
  text: string,
  repoDir: string
): FileAnalysis {
  if (isPythonFile(file)) return parsePythonFile(file, text, repoDir)
  if (isGoFile(file)) return parseGoFile(file, text, repoDir)
  throw new Error(`Unsupported structured language file: ${file}`)
}
