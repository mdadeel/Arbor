import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { runAnalysis } from './index'

const dirs: string[] = []

function makeRepo(config?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-config-'))
  dirs.push(dir)
  fs.mkdirSync(path.join(dir, 'src', 'generated'), { recursive: true })
  fs.writeFileSync(
    path.join(dir, 'src', 'app.ts'),
    'const token = "ghp_' + 'a'.repeat(36) + '"\nexport const value = token\n'
  )
  fs.writeFileSync(
    path.join(dir, 'src', 'generated', 'gen.ts'),
    `export const key = process.env.GENERATED_ONLY\n`
  )
  if (config !== undefined) fs.writeFileSync(path.join(dir, '.arbor.json'), config)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('.arbor.json configuration', () => {
  it('ignores configured paths and disables configured rules', () => {
    const dir = makeRepo(
      JSON.stringify({
        ignore: ['src/generated/**'],
        rules: { 'secret-github-personal-access-token': 'off' },
      })
    )

    const report = runAnalysis(dir)

    expect(report.findings.some((f) => f.ruleId === 'secret-github-personal-access-token')).toBe(false)
    expect(report.metrics.sourceEnvVars).not.toContain('GENERATED_ONLY')
    expect(report.metrics.coverage.sourceFiles).toBe(1)
    expect(report.findings.some((f) => f.id === 'arbor-config-invalid')).toBe(false)
  })

  it('keeps normal findings when no config exists', () => {
    const report = runAnalysis(makeRepo())
    expect(report.findings.some((f) => f.ruleId === 'secret-github-personal-access-token')).toBe(true)
    expect(report.findings.some((f) => f.id === 'arbor-config-invalid')).toBe(false)
  })

  it('reports invalid JSON as a warning finding instead of failing the scan', () => {
    const report = runAnalysis(makeRepo('{ nope'))

    const invalid = report.findings.find((f) => f.id === 'arbor-config-invalid')
    expect(invalid).toBeDefined()
    expect(invalid?.severity).toBe('warning')
    expect(invalid?.category).toBe('analysis')
    expect(invalid?.detail).toContain('not valid JSON')
    expect(report.findings.some((f) => f.ruleId === 'secret-github-personal-access-token')).toBe(true)
  })

  it('reports unknown config keys as an invalid config finding', () => {
    const report = runAnalysis(makeRepo(JSON.stringify({ ignroe: [] })))

    const invalid = report.findings.find((f) => f.id === 'arbor-config-invalid')
    expect(invalid).toBeDefined()
    expect(invalid?.detail).toContain('ignroe')
  })
})
