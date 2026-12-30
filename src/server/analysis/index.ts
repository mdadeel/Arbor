import path from 'node:path'
import fs from 'node:fs'
import {
  AnalysisLimitError,
  collectFiles,
  isAstSourceFile,
  isForeignSourceFile,
  isSourceFile,
  readText,
  resolveRepoFile,
} from './walk'
import { parseFile } from './ast'
import { isStructuredLanguageFile, parseStructuredLanguageFile } from './languages'
import { analyzeStructure } from './structure'
import { detectTechStack } from './stack'
import { auditDesignSystem, designSystemFindings } from './designSystem'
import type { ComponentAuditSummary } from './designSystem'
import { computeScores } from './score'
import { enrichFinding } from './finding-guidance'
import { disabledRuleIds, loadArborConfig } from './config'
import {
  ENV_EXAMPLE_FILES,
  scanSecrets,
  unsafeCallFindings,
  isSecretScannableFile,
  accessibilityFindings,
  envCheck,
  findCircularDeps,
  detectUnusedDeps,
  detectDeadExports,
  structureFindings,
  perfFindings,
  docFindings,
} from './checks'
import type { AnalysisReport, FileComplexityEntry, Finding, ImportGraph } from './types'

export { AnalysisLimitError } from './walk'

export const ANALYSIS_VERSION = 3

export interface AnalysisOptions {
  maxFiles: number
  maxRepoSizeBytes: number
  maxFileSizeBytes: number
  maxParseFiles: number
  maxDurationMs: number
  maxDirectoryDepth: number
}

export const DEFAULT_ANALYSIS_OPTIONS: AnalysisOptions = {
  maxFiles: 5000,
  maxRepoSizeBytes: 500 * 1024 * 1024,
  maxFileSizeBytes: 100 * 1024,
  maxParseFiles: 2500,
  maxDurationMs: 300_000,
  maxDirectoryDepth: 64,
}

const COMPONENT_DIRS = new Set(['components', 'ui', 'shared', 'primitives'])
const TOKEN_CANDIDATE_RE = /(theme|tokens|design.?tokens|globals|colors?|variables)\.(css|scss|ts|tsx|js|jsx)$/i
const TAILWIND_CANDIDATE_RE = /tailwind\.config\.(ts|js|mjs|cjs)$/
const HEX_COLOR_RE = /#[\da-f]{3,8}\b/gi
const RGB_COLOR_RE = /rgba?\(|hsla?\(/gi
const COMPONENT_FUNCTION_RE = /export\s+(?:default\s+)?function\s+([A-Z]\w*)/g
const COMPONENT_ARROW_RE = /const\s+([A-Z]\w*)\s*[:=]\s*(?:React\.)?(?:memo\s*\(\s*)?\(?[^)]*\)?\s*=>/g

function countNonEmptyLines(text: string): number {
  let count = 0
  for (const line of text.split(/\r?\n/)) if (line.trim()) count++
  return count
}

function countCommentLines(text: string): number {
  let count = 0
  for (const line of text.split(/\r?\n/)) {
    const value = line.trim()
    if (value.startsWith('//') || value.startsWith('/*') || value.startsWith('*')) count++
  }
  return count
}

function matchesComponentDirectory(file: string): boolean {
  return file.split('/').some((segment) => COMPONENT_DIRS.has(segment))
}

function dependencyFindings(metrics: {
  circularDeps: string[][]
  unusedDeps: string[]
  deadExports: { file: string; name: string }[]
  anyTypes: number
  consoleLogs: number
}): Finding[] {
  const findings: Finding[] = []
  for (const [cycleIndex, cycle] of metrics.circularDeps.slice(0, 5).entries()) {
    findings.push({
      // Indexed: five cycles previously shared one id and collided as React keys.
      id: `circular-dep-${cycleIndex}`,
      ruleId: 'circular-dep',
      category: 'techDebt',
      severity: 'warning',
      title: 'Circular dependency',
      detail: `Import cycle: ${cycle.join(' → ')}. This is a coupling signal, not proof of a runtime bug.`,
      paths: cycle,
    })
  }
  if (metrics.unusedDeps.length) {
    findings.push({
      id: 'unused-deps',
      category: 'techDebt',
      severity: 'info',
      title: `${metrics.unusedDeps.length} possibly unused dependency(ies)`,
      detail: metrics.unusedDeps.slice(0, 10).join(', '),
      count: metrics.unusedDeps.length,
    })
  }
  if (metrics.deadExports.length) {
    findings.push({
      id: 'dead-exports',
      category: 'techDebt',
      severity: 'info',
      title: `${metrics.deadExports.length} export(s) not found in static imports`,
      detail: metrics.deadExports
        .slice(0, 6)
        .map((item) => `${item.file}#${item.name}`)
        .join(', '),
      count: metrics.deadExports.length,
    })
  }
  if (metrics.anyTypes > 3) {
    findings.push({
      id: 'any-types',
      category: 'techDebt',
      severity: metrics.anyTypes > 20 ? 'warning' : 'info',
      title: `${metrics.anyTypes} explicit \`any\` type usages`,
      detail: 'Explicit any types weaken compile-time guarantees in the locations where they occur.',
      count: metrics.anyTypes,
    })
  }
  if (metrics.consoleLogs > 2) {
    findings.push({
      id: 'console-logs',
      category: 'techDebt',
      severity: 'info',
      title: `${metrics.consoleLogs} console.log calls`,
      detail: 'Static scan found console.log calls; some may be intentional diagnostics.',
      count: metrics.consoleLogs,
    })
  }
  return findings
}

function countTextMatches(text: string, expression: RegExp): number {
  return (text.match(expression) ?? []).length
}

const SEVERITY_RANK: Record<Finding['severity'], number> = {
  critical: 0,
  warning: 1,
  info: 2,
}

const MAX_FINDINGS = 50

/**
 * Per-category ceilings. Without these a single prolific rule (a11y image alt text
 * is the usual offender) consumes every warning slot and hides structural,
 * environment and dependency findings entirely.
 */
const CATEGORY_BUDGET: Partial<Record<Finding['category'], number>> = {
  accessibility: 10,
  security: 25,
  techDebt: 15,
}

/**
 * Order by severity, then fill the report honoring per-category budgets, so critical
 * signals are never dropped and no single rule can crowd out the rest.
 */
function finalizeFindings(findings: Finding[]): Finding[] {
  const ordered = findings
    .map((finding, index) => ({ finding, index }))
    .sort(
      (a, b) =>
        (SEVERITY_RANK[a.finding.severity] ?? 3) - (SEVERITY_RANK[b.finding.severity] ?? 3) ||
        a.index - b.index
    )
    .map(({ finding }) => finding)

  const usedByCategory = new Map<string, number>()
  const kept: Finding[] = []
  for (const finding of ordered) {
    if (kept.length >= MAX_FINDINGS) break
    const used = usedByCategory.get(finding.category) ?? 0
    if (used >= (CATEGORY_BUDGET[finding.category] ?? MAX_FINDINGS)) continue
    usedByCategory.set(finding.category, used + 1)
    kept.push(finding)
  }
  return kept.map((finding) => enrichFinding(finding))
}

export function runAnalysis(
  repoDir: string,
  overrides: Partial<AnalysisOptions> = {}
): AnalysisReport {
  const options = { ...DEFAULT_ANALYSIS_OPTIONS, ...overrides }
  const startedAt = Date.now()
  const checkDeadline = () => {
    if (Date.now() - startedAt > options.maxDurationMs) {
      throw new AnalysisLimitError(
        `Analysis exceeded its ${Math.ceil(options.maxDurationMs / 1000)} second processing budget.`,
        'ANALYSIS_TIMEOUT'
      )
    }
  }

  // Per-repo config never fails the scan: an invalid file is ignored and
  // surfaced as a warning finding below.
  const { config, error: configError } = loadArborConfig(repoDir)
  const inventory = collectFiles(repoDir, {
    maxFiles: options.maxFiles,
    maxRepoBytes: options.maxRepoSizeBytes,
    maxDepth: options.maxDirectoryDepth,
    ignore: config.ignore,
  })
  checkDeadline()
  const files = inventory.files.map((entry) => entry.path)
  const sourceEntries = inventory.files.filter((entry) => isSourceFile(entry.path))
  const sourceEntriesWithinSize = sourceEntries.filter((entry) => entry.sizeBytes <= options.maxFileSizeBytes)
  const parseableEntries = sourceEntriesWithinSize.filter(
    (entry) => isAstSourceFile(entry.path) || isStructuredLanguageFile(entry.path)
  )
  const parseEntries = parseableEntries.slice(0, options.maxParseFiles)
  const parsePaths = new Set(parseEntries.map((entry) => entry.path))
  const entryByPath = new Map(inventory.files.map((entry) => [entry.path, entry]))

  const stack = detectTechStack(repoDir, files)
  checkDeadline()
  const lineCounts = new Map<string, number>()
  const sourceImports = new Map<string, string[]>()
  const exportedByFile = new Map<string, string[]>()
  const importedNamesByTarget = new Map<string, Set<string>>()
  const graphNodes = new Set<string>()
  const edges: [string, string][] = []
  const secretFindings: Finding[] = []
  const unsafeFindings: Finding[] = []
  const a11yFindings: Finding[] = []
  const sourceEnvSet = new Set<string>()
  const tokenTextCache = new Map<string, string | null>()
  const fileComplexities: FileComplexityEntry[] = []

  let parsedFiles = 0
  let parseFailedFiles = 0
  let unreadableSourceFiles = 0
  let components = 0
  let hooks = 0
  let anyTypes = 0
  let consoleLogs = 0
  let reactFiles = 0
  let clientFiles = 0
  let clientComponents = 0
  let serverComponents = 0
  let todos = 0
  let imgTags = 0
  let nextImage = false
  let jsdocCount = 0
  let commentLines = 0
  let componentHardcodedColors = 0
  let componentVariantFiles = 0
  let designComponentCount = 0

  for (const entry of sourceEntries) {
    checkDeadline()
    if (entry.sizeBytes > options.maxFileSizeBytes) continue

    const text = readText(entry.path, options.maxFileSizeBytes, entry.sizeBytes)
    if (text == null) {
      unreadableSourceFiles++
      continue
    }

    const relativePath = entry.relativePath
    lineCounts.set(relativePath, countNonEmptyLines(text))
    commentLines += countCommentLines(text)
    jsdocCount += countTextMatches(text, /\/\*\*/g)
    todos += countTextMatches(text, /(?:TODO|FIXME|HACK)/g)
    imgTags += countTextMatches(text, /\b<img\b/g)
    secretFindings.push(...scanSecrets(text, relativePath))
    a11yFindings.push(...accessibilityFindings(text, relativePath))

    for (const match of text.matchAll(/process\.env\.([A-Z0-9_]+)/g)) sourceEnvSet.add(match[1])
    for (const match of text.matchAll(/import\.meta\.env\.([A-Z0-9_]+)/g)) sourceEnvSet.add(match[1])
    for (const match of text.matchAll(/process\.env\[['"]([A-Z0-9_]+)['"]\]/g)) sourceEnvSet.add(match[1])

    if (TOKEN_CANDIDATE_RE.test(path.basename(entry.path)) || TAILWIND_CANDIDATE_RE.test(path.basename(entry.path))) {
      tokenTextCache.set(entry.path, text)
    }

    if (matchesComponentDirectory(relativePath)) {
      componentHardcodedColors += countTextMatches(text, HEX_COLOR_RE)
      componentHardcodedColors += countTextMatches(text, RGB_COLOR_RE)
      if (/\bvariant\s*\??[:=]/.test(text)) componentVariantFiles++
      designComponentCount += countTextMatches(text, COMPONENT_FUNCTION_RE)
      designComponentCount += countTextMatches(text, COMPONENT_ARROW_RE)
    }

    if (!parsePaths.has(entry.path)) continue

    let parsed
    try {
      parsed = isStructuredLanguageFile(entry.path)
        ? parseStructuredLanguageFile(entry.path, text, repoDir)
        : parseFile(entry.path, text, repoDir)
    } catch {
      parseFailedFiles++
      continue
    }
    for (const envName of parsed.processEnv) sourceEnvSet.add(envName)
    if (parsed.parseFailed) parseFailedFiles++
    else {
      // Count successes only: `parsedFiles` feeds the "N of M files were
      // parsed" coverage message, which must not include failed parses.
      parsedFiles++
      fileComplexities.push({
        file: relativePath,
        loc: lineCounts.get(relativePath) ?? 0,
        cyclomaticComplexity: parsed.cyclomaticComplexity,
        functionCount: parsed.functionCount,
      })
    }

    unsafeFindings.push(...unsafeCallFindings(parsed.unsafeCalls, relativePath))
    components += parsed.components
    hooks += parsed.hooks
    anyTypes += parsed.anyTypes
    consoleLogs += parsed.consoleLogs
    nextImage ||= parsed.nextImageImports
    if (parsed.isReactFile) {
      reactFiles++
      if (parsed.clientDirective) clientFiles++
    }
    if (parsed.clientDirective) clientComponents += parsed.components
    else serverComponents += parsed.components

    const imports = [...parsed.imports]
    sourceImports.set(relativePath, imports)
    for (const [target, names] of Object.entries(parsed.importedNamesByTarget)) {
      let used = importedNamesByTarget.get(target)
      if (!used) {
        used = new Set<string>()
        importedNamesByTarget.set(target, used)
      }
      for (const name of names) used.add(name)
    }
    if (parsed.exportedNames.length || parsed.hasDefaultExport) {
      exportedByFile.set(relativePath, [...parsed.exportedNames, parsed.hasDefaultExport ? 'default' : ''].filter(Boolean))
    }
    graphNodes.add(relativePath)
    for (const target of parsed.localTargets) edges.push([relativePath, target])
  }

  checkDeadline()
  const structure = analyzeStructure(repoDir, files, lineCounts)
  checkDeadline()
  const circularDeps = findCircularDeps({ nodes: [...graphNodes], edges })
  const importedSpecifiers = [...sourceImports.values()].flat()
  const readBoundedText = (file: string) => {
    const cached = tokenTextCache.get(file)
    if (cached !== undefined || tokenTextCache.has(file)) return cached ?? null
    const entry = entryByPath.get(file)
    if (!entry || entry.sizeBytes > options.maxFileSizeBytes) return null
    return readText(file, options.maxFileSizeBytes, entry.sizeBytes)
  }
  const unusedDeps = detectUnusedDeps(repoDir, importedSpecifiers, readBoundedText)
  const deadExports = detectDeadExports(exportedByFile, importedNamesByTarget)
  checkDeadline()

  // Credentials leak through config, env, CI and infra files far more often than
  // through application source, which is all the original scan covered.
  for (const entry of inventory.files) {
    checkDeadline()
    if (isSourceFile(entry.path)) continue
    if (!isSecretScannableFile(entry.relativePath)) continue
    if (entry.sizeBytes > options.maxFileSizeBytes) continue
    const text = readBoundedText(entry.path)
    if (text == null) continue
    secretFindings.push(...scanSecrets(text, entry.relativePath))
  }

  const componentEntries = inventory.files.filter((entry) => matchesComponentDirectory(entry.relativePath))
  const componentDirectories = [...new Set(
    componentEntries.flatMap((entry) => entry.relativePath.split('/').filter((segment) => COMPONENT_DIRS.has(segment)))
  )].sort()
  for (const entry of componentEntries) {
    if (isSourceFile(entry.path) || entry.sizeBytes > options.maxFileSizeBytes) continue
    const extension = path.extname(entry.path).toLowerCase()
    if (!['.css', '.scss', '.sass', '.less', '.html', '.md', '.mdx'].includes(extension)) continue
    const text = readBoundedText(entry.path)
    if (!text) continue
    componentHardcodedColors += countTextMatches(text, HEX_COLOR_RE)
    componentHardcodedColors += countTextMatches(text, RGB_COLOR_RE)
  }

  const componentSummary: ComponentAuditSummary = {
    componentFiles: componentEntries.length,
    components: designComponentCount,
    componentDirs: componentDirectories,
    hardcodedColors: componentHardcodedColors,
    variantComponents: componentVariantFiles,
  }
  const designSystem = auditDesignSystem(repoDir, files, readBoundedText, componentSummary)
  checkDeadline()
  const secrets = secretFindings.filter((finding) => finding.severity === 'critical')
  const weakSecrets = secretFindings.filter((finding) => finding.severity !== 'critical')
  const env = envCheck(repoDir, sourceEnvSet)
  const readmePath = ['README.md', 'readme.md', 'README', 'README.mdx']
    .map((name) => resolveRepoFile(repoDir, name))
    .find((candidate): candidate is string => candidate != null)
  const readmeExists = readmePath != null
  // Presence alone says nothing: a one-line stub and a real guide both "have a README".
  let readmeBytes = 0
  if (readmePath) {
    try {
      readmeBytes = fs.statSync(readmePath).size
    } catch {
      readmeBytes = 0
    }
  }
  const commentRatio = commentLines / Math.max(1, structure.loc)

  const textAssetExtensions = new Set(['.css', '.scss', '.sass', '.less', '.html', '.md', '.mdx'])
  const envExampleNames = new Set<string>(ENV_EXAMPLE_FILES)
  const relevantTextEntries = inventory.files.filter((entry) => {
    const base = path.basename(entry.path)
    return isSourceFile(entry.path) ||
      base === 'package.json' ||
      envExampleNames.has(base) ||
      TOKEN_CANDIDATE_RE.test(base) ||
      TAILWIND_CANDIDATE_RE.test(base) ||
      (matchesComponentDirectory(entry.relativePath) && textAssetExtensions.has(path.extname(entry.path).toLowerCase()))
  })
  const skippedLargeFiles = relevantTextEntries.filter((entry) => entry.sizeBytes > options.maxFileSizeBytes).length
  const unsupportedSourceFiles = sourceEntries.filter(
    (entry) => !isAstSourceFile(entry.path) && !isStructuredLanguageFile(entry.path)
  ).length
  // Source in languages the engine cannot parse at all (Go, Python, Rust, …). Without
  // this the report looks complete for a repository none of whose code was read.
  const foreignSourceEntries = inventory.files.filter((entry) => isForeignSourceFile(entry.path))
  const foreignSourceFiles = foreignSourceEntries.length
  const parserLimitReached = parseableEntries.length > parseEntries.length
  const partial = Boolean(
    inventory.truncated || skippedLargeFiles || parserLimitReached || parseFailedFiles ||
    unsupportedSourceFiles || unreadableSourceFiles || foreignSourceFiles
  )
  const coverage = {
    filesIncluded: inventory.files.length,
    discoveredFilesAtLeast: inventory.discoveredFilesAtLeast,
    sourceFiles: sourceEntries.length,
    parsedFiles,
    parseFailedFiles,
    skippedLargeFiles,
    unsupportedSourceFiles,
    foreignSourceFiles,
    unreadableSourceFiles,
    truncated: inventory.truncated,
    partial,
    repoBytes: inventory.repoBytes,
    maxFiles: options.maxFiles,
    maxFileSizeBytes: options.maxFileSizeBytes,
    maxParseFiles: options.maxParseFiles,
  }

  const metrics = {
    commentRatio,
    clientRatio: reactFiles ? clientFiles / reactFiles : 0,
  }

  const findings: Finding[] = [
    // Budgets are applied in finalizeFindings; no rule is truncated before ordering.
    ...secretFindings,
    ...unsafeFindings,
    ...a11yFindings,
    ...structureFindings(structure),
    ...dependencyFindings({ circularDeps, unusedDeps, deadExports, anyTypes, consoleLogs }),
    ...perfFindings({ reactFiles, clientFiles, imgTags, nextImage }),
    ...docFindings(readmeExists, metrics.commentRatio, jsdocCount),
    ...designSystemFindings(designSystem),
  ]

  if (partial) {
    const reasons: string[] = []
    if (inventory.truncated) {
      reasons.push(`File traversal reached the ${options.maxFiles.toLocaleString()}-file limit (at least ${inventory.discoveredFilesAtLeast.toLocaleString()} files were encountered).`)
    }
    if (skippedLargeFiles) {
      reasons.push(`${skippedLargeFiles} file(s) larger than ${Math.round(options.maxFileSizeBytes / 1024)} KiB were not read.`)
    }
    if (parserLimitReached) {
      reasons.push(`Source inspection was capped at ${options.maxParseFiles.toLocaleString()} of ${parseableEntries.length.toLocaleString()} supported source files.`)
    }
    if (parseFailedFiles) reasons.push(`${parseFailedFiles} source file(s) could not be parsed.`)
    if (unsupportedSourceFiles) reasons.push(`${unsupportedSourceFiles} Vue/Svelte source file(s) were counted but not AST-analyzed.`)
    if (foreignSourceFiles) {
      reasons.push(
        `${foreignSourceFiles} source file(s) are in languages this engine cannot analyze (credential scanning still applied); structure, dependency and complexity findings do not cover them.`
      )
    }
    if (unreadableSourceFiles) reasons.push(`${unreadableSourceFiles} source file(s) could not be read as bounded UTF-8 text.`)
    const nothingParsed = parsedFiles === 0 && foreignSourceFiles > 0
    findings.push({
      id: 'analysis-coverage',
      category: 'analysis',
      severity: nothingParsed ? 'critical' : 'warning',
      title: nothingParsed
        ? 'No source code was analyzed — scores reflect repository layout only'
        : 'Partial analysis — review scan coverage',
      detail: reasons.join(' '),
      count: skippedLargeFiles + parseFailedFiles + unreadableSourceFiles,
      evidence: [
        `${coverage.parsedFiles} of ${coverage.sourceFiles} source files were parsed`,
        `${coverage.filesIncluded} repository files were included (${(coverage.repoBytes / (1024 * 1024)).toFixed(1)} MiB indexed)`,
      ],
    })
  }

  if (env.missingFromExample.length) {
    findings.push({
      id: 'env-docs',
      category: 'environment',
      severity: 'warning',
      title: `${env.missingFromExample.length} environment variable(s) are undocumented`,
      detail: env.missingFromExample.slice(0, 10).join(', ') + (env.missingFromExample.length > 10 ? ', …' : ''),
      count: env.missingFromExample.length,
    })
  }
  if (!env.hasExample && sourceEnvSet.size > 0) {
    findings.push({
      id: 'no-env-example',
      category: 'environment',
      severity: 'warning',
      title: 'No .env.example found',
      detail: 'Add a safe example file with variable names and non-secret placeholder values.',
    })
  }
  if (structure.hugeFiles.length && reactFiles === 0 && components === 0) {
    findings.push({
      id: 'structure-hint',
      category: 'structure',
      severity: 'info',
      title: 'Large-file-heavy structure detected',
      detail: 'The scan found large source files but few recognizable React components; confirm that this matches the project architecture.',
    })
  }
  if (configError) {
    findings.push({
      id: 'arbor-config-invalid',
      ruleId: 'arbor-config-invalid',
      category: 'analysis',
      severity: 'warning',
      title: 'Invalid .arbor.json — configuration ignored',
      detail: `.arbor.json could not be used: ${configError}. The scan ran with built-in defaults.`,
      evidence: [`.arbor.json rejected (${configError})`],
    })
  }

  const disabled = disabledRuleIds(config)
  const activeFindings = disabled.size
    ? findings.filter((finding) => !disabled.has(finding.ruleId ?? finding.id))
    : findings

  const scores = computeScores({
    avgFileLines: structure.avgFileLines,
    topLevelDirs: structure.topLevelDirs.length,
    entryPoints: structure.entryPoints.length,
    configFiles: structure.configFiles.length,
    circularDeps: circularDeps.length,
    hugeFiles: structure.hugeFiles.length,
    unusedDeps: unusedDeps.length,
    deadExports: deadExports.length,
    anyTypes,
    consoleLogs,
    clientRatio: metrics.clientRatio,
    imgTags,
    hasNextImage: nextImage,
    readme: readmeExists,
    commentRatio: metrics.commentRatio,
    jsdocCount,
    secrets: secrets.length,
    weakSecrets: weakSecrets.length,
    injectionRisks: unsafeFindings.filter((finding) => finding.severity === 'critical').length,
    unsafePatterns: unsafeFindings.filter((finding) => finding.severity !== 'critical').length,
    readmeBytes,
    analyzedFiles: parsedFiles,
    reactFiles,
    // Mean outgoing local imports per module: the coupling signal the graph already had.
    avgFanOut: graphNodes.size > 0 ? edges.length / graphNodes.size : 0,
    missingEnvDocs: env.missingFromExample.length,
    hasEnvExample: env.hasExample,
    dsComponentFiles: designSystem.componentFiles,
    dsTokens: designSystem.tokenType != null,
    dsHardcodedColors: designSystem.hardcodedColors,
    dsVariantRatio: designSystem.componentFiles > 0
      ? designSystem.variantComponents / designSystem.componentFiles
      : 0,
  })

  checkDeadline()
  return {
    techStack: stack,
    structure,
    metrics: {
      files: parsedFiles,
      loc: structure.loc,
      components,
      hooks,
      anyTypes,
      consoleLogs,
      todos,
      reactFiles,
      clientFiles,
      serverComponents,
      clientComponents,
      unusedDeps,
      deadExports: deadExports.map((item) => `${item.file}#${item.name}`),
      circularDeps,
      imgTagCount: imgTags,
      nextImageCount: nextImage ? 1 : 0,
      jsdocCount,
      commentRatio: metrics.commentRatio,
      sourceEnvVars: [...sourceEnvSet].sort(),
      fileComplexities: fileComplexities.sort(
        (a, b) => b.cyclomaticComplexity - a.cyclomaticComplexity || b.loc - a.loc || a.file.localeCompare(b.file)
      ),
      coverage,
    },
    importGraph: { nodes: [...graphNodes], edges } as ImportGraph,
    designSystem,
    findings: finalizeFindings(activeFindings),
    scores,
  }
}
