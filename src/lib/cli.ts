import path from 'node:path'
import type { AnalysisReport, FindingSeverity } from '@/server/analysis/types'
import type { ExportableAnalysis, ExportableProject } from '@/lib/export-report'
import { generateMarkdownReport } from '@/lib/export-report'
import { generateSarifReport } from '@/lib/sarif'

export const ARBOR_CLI_VERSION = '0.1.0'

export const CLI_FORMATS = ['pretty', 'json', 'sarif', 'markdown'] as const
export type CliFormat = (typeof CLI_FORMATS)[number]

export const CLI_FAIL_ON = ['none', 'warning', 'critical'] as const
export type CliFailOn = (typeof CLI_FAIL_ON)[number]

export const CLI_USAGE = `Usage: arbor [analyze] [path] [options]

Run Arbor's deterministic static analysis on a local JavaScript/TypeScript
directory. Local runs never call the network, database, OSV.dev, or AI.

Options:
  --format <pretty|json|sarif|markdown>  Output format (default: pretty)
  --out <file>                           Write selected format to a file and
                                         print the pretty summary to stdout
  --fail-on <none|warning|critical>      Exit 1 when findings at or above this
                                         severity exist (default: none)
  -h, --help                             Show this help
  -v, --version                          Show CLI version`

export class CliUsageError extends Error {
  readonly exitCode = 2

  constructor(message: string) {
    super(message)
    this.name = 'CliUsageError'
  }
}

export interface ParseCliOptions {
  cwd?: string
}

export interface ParsedCliArgs {
  help: boolean
  version: boolean
  command: 'analyze'
  dir: string
  format: CliFormat
  failOn: CliFailOn
  out: string | null
}

function isCliFormat(value: string): value is CliFormat {
  return (CLI_FORMATS as readonly string[]).includes(value)
}

function isCliFailOn(value: string): value is CliFailOn {
  return (CLI_FAIL_ON as readonly string[]).includes(value)
}

export function parseCliArgs(argv: readonly string[], options: ParseCliOptions = {}): ParsedCliArgs {
  const cwd = options.cwd ?? process.cwd()
  let format: CliFormat = 'pretty'
  let failOn: CliFailOn = 'none'
  let out: string | null = null
  let help = false
  let version = false
  let endOfFlags = false
  const positionals: string[] = []

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (!endOfFlags && arg === '--') {
      endOfFlags = true
      continue
    }
    if (!endOfFlags && (arg === '--help' || arg === '-h')) {
      help = true
      continue
    }
    if (!endOfFlags && (arg === '--version' || arg === '-v')) {
      version = true
      continue
    }
    if (!endOfFlags && arg.startsWith('-') && arg !== '-') {
      const equalsIndex = arg.indexOf('=')
      const flag = equalsIndex === -1 ? arg : arg.slice(0, equalsIndex)
      const inline = equalsIndex === -1 ? undefined : arg.slice(equalsIndex + 1)
      const readValue = (): string => {
        if (inline !== undefined) return inline
        const next = argv[index + 1]
        if (next === undefined) throw new CliUsageError(`Missing value for ${flag}`)
        index++
        return next
      }
      if (flag === '--format') {
        const value = readValue()
        if (!isCliFormat(value)) {
          throw new CliUsageError(`Unsupported format '${value}'. Expected one of: ${CLI_FORMATS.join(', ')}.`)
        }
        format = value
      } else if (flag === '--fail-on') {
        const value = readValue()
        if (!isCliFailOn(value)) {
          throw new CliUsageError(`Unsupported fail-on threshold '${value}'. Expected one of: ${CLI_FAIL_ON.join(', ')}.`)
        }
        failOn = value
      } else if (flag === '--out') {
        const value = readValue()
        if (!value) throw new CliUsageError('Missing value for --out')
        out = path.resolve(cwd, value)
      } else {
        throw new CliUsageError(`Unknown option: ${flag}`)
      }
      continue
    }
    positionals.push(arg)
  }

  if (!help && !version && positionals[0] === 'analyze') {
    positionals.shift()
  }
  if (!help && !version && positionals.length > 1) {
    throw new CliUsageError(`Unexpected argument: ${positionals[1]}`)
  }

  return {
    help,
    version,
    command: 'analyze',
    dir: path.resolve(cwd, positionals[0] ?? '.'),
    format,
    failOn,
    out,
  }
}

export interface FindingCounts {
  total: number
  critical: number
  warning: number
  info: number
}

export function countFindings(report: Pick<AnalysisReport, 'findings'>): FindingCounts {
  const counts: FindingCounts = { total: report.findings.length, critical: 0, warning: 0, info: 0 }
  for (const finding of report.findings) {
    const severity: FindingSeverity = finding.severity
    if (severity === 'critical') counts.critical++
    else if (severity === 'warning') counts.warning++
    else counts.info++
  }
  return counts
}

export function resolveExitCode(report: Pick<AnalysisReport, 'findings'>, failOn: CliFailOn): number {
  if (failOn === 'none') return 0
  const counts = countFindings(report)
  if (failOn === 'critical') return counts.critical > 0 ? 1 : 0
  return counts.critical + counts.warning > 0 ? 1 : 0
}

export function buildLocalProject(dir: string): ExportableProject {
  const name = path.basename(path.resolve(dir)) || 'repository'
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'repository'
  return {
    id: 'local',
    slug,
    name,
    repoFullName: `local/${slug}`,
    defaultBranch: 'local',
    repoUrl: 'https://arborgit.vercel.app',
    description: null,
  }
}

export interface LocalAnalysisOptions {
  createdAt?: string
  durationMs?: number | null
  branch?: string
  commitSha?: string | null
}

export function buildLocalAnalysis(
  report: AnalysisReport,
  options: LocalAnalysisOptions = {}
): ExportableAnalysis {
  return {
    id: 'local',
    status: 'completed',
    branch: options.branch ?? 'local',
    commitSha: options.commitSha ?? null,
    overallScore: report.scores.overall,
    architectureScore: report.scores.architecture,
    techDebtScore: report.scores.techDebt,
    performanceScore: report.scores.performance,
    documentationScore: report.scores.documentation,
    securityScore: report.scores.security,
    designSystemScore: report.scores.designSystem,
    techStack: report.techStack,
    structure: report.structure as unknown as Record<string, unknown>,
    findings: report.findings,
    metrics: report.metrics as unknown as Record<string, unknown>,
    durationMs: options.durationMs ?? null,
    createdAt: options.createdAt ?? new Date().toISOString(),
  }
}

export interface FormatOptions extends LocalAnalysisOptions {
  dir: string
}

export function formatPrettyReport(
  report: AnalysisReport,
  options: Pick<FormatOptions, 'dir' | 'durationMs'>
): string {
  const project = buildLocalProject(options.dir)
  const counts = countFindings(report)
  const stack = [
    report.techStack.framework,
    report.techStack.languages.join('/'),
    report.techStack.packageManager,
  ]
    .filter(Boolean)
    .join(' ')
  const duration =
    typeof options.durationMs === 'number' ? ` in ${(options.durationMs / 1000).toFixed(1)}s` : ''
  const scores = report.scores
  const lines = [
    `Arbor analysis: ${project.name}`,
    `  path: ${options.dir}${duration}`,
    `  files ${report.structure.fileCount} | loc ${report.structure.loc} | components ${report.metrics.components} | hooks ${report.metrics.hooks}`,
    `  stack: ${stack || 'unknown'}`,
    `  scores: overall=${scores.overall ?? 'n/a'} arch=${scores.architecture ?? 'n/a'} debt=${scores.techDebt ?? 'n/a'} perf=${scores.performance ?? 'n/a'} docs=${scores.documentation ?? 'n/a'} sec=${scores.security ?? 'n/a'} ds=${scores.designSystem ?? 'n/a'}`,
    `  findings: ${counts.total} total (${counts.critical} critical, ${counts.warning} warning, ${counts.info} info)`,
  ]
  for (const finding of report.findings) {
    const location = finding.file ? ` @ ${finding.file}${finding.line ? `:${finding.line}` : ''}` : ''
    const detail = finding.detail ? ` - ${finding.detail}` : ''
    lines.push(`  [${finding.severity}/${finding.category}] ${finding.title}${location}${detail}`)
  }
  return lines.join('\n')
}

export function formatJsonReport(report: AnalysisReport): string {
  return JSON.stringify(report, null, 2)
}

export function formatSarifReport(report: AnalysisReport, options: FormatOptions): string {
  return generateSarifReport(buildLocalProject(options.dir), buildLocalAnalysis(report, options))
}

export function formatMarkdownReport(report: AnalysisReport, options: FormatOptions): string {
  return generateMarkdownReport(buildLocalProject(options.dir), buildLocalAnalysis(report, options))
}

export function formatCliReport(
  report: AnalysisReport,
  options: FormatOptions & { format: CliFormat }
): string {
  switch (options.format) {
    case 'json':
      return formatJsonReport(report)
    case 'sarif':
      return formatSarifReport(report, options)
    case 'markdown':
      return formatMarkdownReport(report, options)
    default:
      return formatPrettyReport(report, options)
  }
}
