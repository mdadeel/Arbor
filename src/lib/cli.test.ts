import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ARBOR_CLI_VERSION,
  CLI_USAGE,
  CliUsageError,
  buildLocalAnalysis,
  buildLocalProject,
  countFindings,
  formatCliReport,
  formatJsonReport,
  formatMarkdownReport,
  formatPrettyReport,
  formatSarifReport,
  parseCliArgs,
  resolveExitCode,
} from './cli'
import type { AnalysisReport } from '@/server/analysis/types'

function makeReport(overrides: Partial<AnalysisReport> = {}): AnalysisReport {
  return {
    techStack: {
      languages: ['TypeScript'],
      framework: 'Next.js',
      packageManager: 'npm',
      databases: [],
      testing: ['vitest'],
      ui: [],
      keyDeps: [],
      typescript: true,
      monorepo: false,
    },
    structure: {
      fileCount: 2,
      loc: 30,
      avgFileLines: 15,
      dirs: [],
      topLevelDirs: ['src'],
      entryPoints: ['src/index.ts'],
      configFiles: [],
      hugeFiles: [],
      tree: [],
    },
    metrics: {
      files: 2,
      loc: 30,
      coverage: {
        filesIncluded: 2,
        discoveredFilesAtLeast: 2,
        sourceFiles: 2,
        parsedFiles: 2,
        parseFailedFiles: 0,
        skippedLargeFiles: 0,
        unsupportedSourceFiles: 0,
        foreignSourceFiles: 0,
        unreadableSourceFiles: 0,
        truncated: false,
        partial: false,
        repoBytes: 1000,
        maxFiles: 5000,
        maxFileSizeBytes: 100 * 1024,
        maxParseFiles: 2500,
      },
      components: 1,
      hooks: 0,
      anyTypes: 0,
      consoleLogs: 0,
      todos: 0,
      reactFiles: 1,
      clientFiles: 0,
      serverComponents: 1,
      clientComponents: 0,
      unusedDeps: [],
      deadExports: [],
      circularDeps: [],
      imgTagCount: 0,
      nextImageCount: 0,
      jsdocCount: 0,
      commentRatio: 0,
      sourceEnvVars: [],
    },
    importGraph: { nodes: ['src/index.ts'], edges: [] },
    designSystem: {
      componentFiles: 0,
      components: 0,
      componentDirs: [],
      tokenFiles: [],
      tokenType: null,
      hardcodedColors: 0,
      variantComponents: 0,
    },
    findings: [
      {
        id: 'secret-1',
        ruleId: 'secret-token',
        category: 'security',
        severity: 'critical',
        title: 'Possible secret',
        detail: 'Token-like value',
        file: 'src/index.ts',
        line: 3,
      },
      {
        id: 'console-1',
        ruleId: 'console-logs',
        category: 'techDebt',
        severity: 'warning',
        title: 'Console logs',
        detail: 'Found console.log',
        file: 'src/index.ts',
      },
      {
        id: 'readme-1',
        ruleId: 'no-readme',
        category: 'documentation',
        severity: 'info',
        title: 'Missing README',
        detail: 'No README',
      },
    ],
    scores: {
      overall: 72,
      architecture: 80,
      techDebt: 60,
      performance: 90,
      documentation: 50,
      security: 65,
      designSystem: 70,
    },
    ...overrides,
  }
}

describe('parseCliArgs', () => {
  const cwd = path.resolve('project-root')

  it('parses defaults and the optional analyze subcommand', () => {
    expect(parseCliArgs([], { cwd })).toEqual({
      help: false,
      version: false,
      command: 'analyze',
      dir: cwd,
      format: 'pretty',
      failOn: 'none',
      out: null,
    })
    const parsed = parseCliArgs(['analyze', 'packages/app'], { cwd })
    expect(parsed.dir).toBe(path.join(cwd, 'packages/app'))
    expect(parseCliArgs(['packages/app'], { cwd }).dir).toBe(path.join(cwd, 'packages/app'))
  })

  it('parses flags in any order and resolves --out relative to cwd', () => {
    const parsed = parseCliArgs(
      ['analyze', '.', '--format', 'sarif', '--out', 'reports/arbor.sarif', '--fail-on=critical'],
      { cwd }
    )
    expect(parsed).toMatchObject({
      command: 'analyze',
      format: 'sarif',
      failOn: 'critical',
      out: path.join(cwd, 'reports/arbor.sarif'),
    })
  })

  it('supports help/version and the option terminator for dash paths', () => {
    expect(parseCliArgs(['--help'], { cwd })).toMatchObject({ help: true })
    expect(parseCliArgs(['-h'], { cwd })).toMatchObject({ help: true })
    expect(parseCliArgs(['--version'], { cwd })).toMatchObject({ version: true })
    expect(parseCliArgs(['--', '-odd-dir'], { cwd }).dir).toBe(path.join(cwd, '-odd-dir'))
  })

  it('rejects invalid arguments with usage errors', () => {
    const cases = [
      ['--bogus'],
      ['--format'],
      ['--format', 'xml'],
      ['--fail-on', 'high'],
      ['--out'],
      ['analyze', 'a', 'b'],
    ]
    for (const args of cases) {
      expect(() => parseCliArgs(args, { cwd })).toThrow(CliUsageError)
    }
  })
})

describe('report formatting', () => {
  const report = makeReport()
  const dir = path.resolve('sample-repo')
  const project = buildLocalProject(dir)
  const analysis = buildLocalAnalysis(report, {
    durationMs: 42,
    createdAt: '2026-12-20T10:00:00.000Z',
  })

  it('builds local project/analysis metadata compatible with exports', () => {
    expect(project).toMatchObject({ name: 'sample-repo', slug: 'sample-repo', repoFullName: 'local/sample-repo' })
    expect(analysis).toMatchObject({
      status: 'completed',
      branch: 'local',
      overallScore: 72,
      architectureScore: 80,
      durationMs: 42,
      createdAt: '2026-12-20T10:00:00.000Z',
    })
    expect(analysis.findings).toHaveLength(3)
  })

  it('counts findings by severity', () => {
    expect(countFindings(report)).toEqual({ total: 3, critical: 1, warning: 1, info: 1 })
  })

  it('formats a readable pretty summary', () => {
    const text = formatPrettyReport(report, { dir, durationMs: 1200 })
    expect(text).toContain('Arbor analysis: sample-repo')
    expect(text).toContain('files 2 | loc 30')
    expect(text).toContain('scores: overall=72')
    expect(text).toContain('1 critical, 1 warning, 1 info')
    expect(text).toContain('[critical/security] Possible secret @ src/index.ts')
    expect(text).toContain('in 1.2s')
  })

  it('formats parseable JSON of the analysis report', () => {
    expect(JSON.parse(formatJsonReport(report))).toEqual(report)
  })

  it('formats SARIF 2.1.0 with findings, locations, and fingerprints', () => {
    const sarif = JSON.parse(formatSarifReport(report, { dir }))
    expect(sarif.version).toBe('2.1.0')
    expect(sarif.runs[0].tool.driver.name).toBe('Arbor')
    expect(sarif.runs[0].results).toHaveLength(3)
    expect(sarif.runs[0].results[0]).toMatchObject({
      ruleId: 'secret-token',
      level: 'error',
      locations: [
        { physicalLocation: { artifactLocation: { uri: 'src/index.ts' }, region: { startLine: 3 } } },
      ],
      partialFingerprints: { arborFindingId: 'secret-1' },
    })
    expect(sarif.runs[0].results[2].locations).toBeUndefined()
  })

  it('formats Markdown using the shared export renderer', () => {
    const markdown = formatMarkdownReport(report, { dir, createdAt: '2026-12-20T10:00:00.000Z' })
    expect(markdown).toContain('# Arbor Architecture Audit Report')
    expect(markdown).toContain('72/100')
    expect(markdown).toContain('src/index.ts')
  })

  it('selects output by format', () => {
    for (const format of ['pretty', 'json', 'sarif', 'markdown'] as const) {
      const output = formatCliReport(report, { format, dir, durationMs: 5 })
      expect(output.length).toBeGreaterThan(0)
    }
  })
})

describe('resolveExitCode', () => {
  it('enforces none, warning, and critical thresholds', () => {
    const clean = makeReport({ findings: [] })
    const warnings = makeReport({ findings: [makeReport().findings[1]] })
    const critical = makeReport()

    expect(resolveExitCode(clean, 'none')).toBe(0)
    expect(resolveExitCode(critical, 'none')).toBe(0)
    expect(resolveExitCode(clean, 'warning')).toBe(0)
    expect(resolveExitCode(warnings, 'warning')).toBe(1)
    expect(resolveExitCode(warnings, 'critical')).toBe(0)
    expect(resolveExitCode(critical, 'critical')).toBe(1)
    expect(resolveExitCode(critical, 'warning')).toBe(1)
  })
})

describe('CLI metadata', () => {
  it('exposes version and usage text', () => {
    expect(ARBOR_CLI_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
    expect(CLI_USAGE).toContain('--format')
    expect(CLI_USAGE).toContain('--fail-on')
    expect(CLI_USAGE).toContain('--out')
  })
})
