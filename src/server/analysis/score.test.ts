import { describe, it, expect } from 'vitest'
import { applyAdvisories, computeScores, type ScoreInput } from './score'
import type { Finding } from './types'

/** A clean, fully-measurable TypeScript/React project. */
const baseline: ScoreInput = {
  avgFileLines: 90,
  topLevelDirs: 4,
  entryPoints: 1,
  configFiles: 3,
  circularDeps: 0,
  hugeFiles: 0,
  unusedDeps: 0,
  deadExports: 0,
  anyTypes: 0,
  consoleLogs: 0,
  clientRatio: 0.2,
  imgTags: 0,
  hasNextImage: true,
  readme: true,
  readmeBytes: 4000,
  commentRatio: 0.12,
  jsdocCount: 20,
  secrets: 0,
  weakSecrets: 0,
  injectionRisks: 0,
  unsafePatterns: 0,
  missingEnvDocs: 0,
  hasEnvExample: true,
  dsComponentFiles: 12,
  dsTokens: true,
  dsHardcodedColors: 0,
  dsVariantRatio: 1,
  analyzedFiles: 40,
  reactFiles: 20,
  avgFanOut: 2,
}

const withInput = (patch: Partial<ScoreInput>) => computeScores({ ...baseline, ...patch })

describe('computeScores — applicability', () => {
  it('scores every dimension for a fully measurable project', () => {
    const s = withInput({})
    for (const value of Object.values(s)) expect(value).not.toBeNull()
    expect(s.overall).toBeGreaterThan(90)
  })

  it('returns null, not 100, for dimensions with no evidence', () => {
    // A repository in a language the engine cannot parse: no AST, no components.
    const s = withInput({ analyzedFiles: 0, reactFiles: 0, imgTags: 0, dsComponentFiles: 0 })
    expect(s.techDebt).toBeNull()
    expect(s.performance).toBeNull()
    expect(s.designSystem).toBeNull()
    // Layout, docs and credential scanning still apply to any repository.
    expect(s.architecture).not.toBeNull()
    expect(s.documentation).not.toBeNull()
    expect(s.security).not.toBeNull()
  })

  it('excludes unmeasured dimensions from overall instead of crediting them', () => {
    // techDebt would have been a free 100; dropping it must not raise the average.
    const measurable = withInput({ security: 20 } as Partial<ScoreInput>)
    const unparsed = withInput({ analyzedFiles: 0, reactFiles: 0, imgTags: 0, dsComponentFiles: 0, secrets: 1 })
    expect(unparsed.techDebt).toBeNull()
    // With one leaked credential and nothing parsed, the result must not look healthy.
    expect(unparsed.overall!).toBeLessThan(75)
    expect(measurable.overall).not.toBeNull()
  })

  it('treats a project with components but no React files as a design-system project', () => {
    const s = withInput({ reactFiles: 0, imgTags: 0 })
    expect(s.performance).toBeNull()
    expect(s.designSystem).not.toBeNull()
  })
})

describe('computeScores — security', () => {
  it('keeps scaling past the first credential instead of saturating', () => {
    const one = withInput({ secrets: 1 }).security!
    const two = withInput({ secrets: 2 }).security!
    const four = withInput({ secrets: 4 }).security!
    expect(one).toBeGreaterThan(two)
    expect(two).toBeGreaterThan(four)
  })

  it('treats undocumented env vars as hygiene, not as a vulnerability', () => {
    // This used to cost 40 points, more than an actual leaked credential.
    const many = withInput({ missingEnvDocs: 40 }).security!
    expect(many).toBeGreaterThanOrEqual(90)
    expect(withInput({ secrets: 1 }).security!).toBeLessThan(many)
  })

  it('penalizes low-confidence hits far less than confirmed ones', () => {
    expect(withInput({ weakSecrets: 3 }).security!).toBeGreaterThan(withInput({ secrets: 1 }).security!)
  })
})

describe('computeScores — documentation', () => {
  it('does not award full credit for a README that only has a title', () => {
    const stub = withInput({ readmeBytes: 40, commentRatio: 0, jsdocCount: 0 }).documentation!
    const real = withInput({ readmeBytes: 8000, commentRatio: 0, jsdocCount: 0 }).documentation!
    expect(stub).toBeLessThan(real)
    expect(stub).toBeLessThan(50)
  })

  it('scales JSDoc credit by codebase size', () => {
    const small = withInput({ jsdocCount: 5, analyzedFiles: 5 }).documentation!
    const large = withInput({ jsdocCount: 5, analyzedFiles: 500 }).documentation!
    expect(small).toBeGreaterThan(large)
  })
})

describe('computeScores — architecture', () => {
  it('uses import-graph coupling, not just cycle count', () => {
    expect(withInput({ avgFanOut: 20 }).architecture!).toBeLessThan(withInput({ avgFanOut: 2 }).architecture!)
  })

  it('counts oversized files against structure as well as debt', () => {
    expect(withInput({ hugeFiles: 4 }).architecture!).toBeLessThan(baseline.hugeFiles === 0 ? withInput({}).architecture! : 100)
  })
})

describe('computeScores — bounds', () => {
  it('clamps every dimension into 0..100 under extreme input', () => {
    const s = withInput({
      secrets: 99, missingEnvDocs: 999, circularDeps: 99, hugeFiles: 99,
      unusedDeps: 99, deadExports: 99, anyTypes: 999, consoleLogs: 999,
      avgFileLines: 9999, topLevelDirs: 99, avgFanOut: 999, dsHardcodedColors: 999,
      readme: false, readmeBytes: 0, hasEnvExample: false, dsTokens: false,
    })
    for (const value of Object.values(s)) {
      if (value == null) continue
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(100)
    }
  })

  it('survives non-finite input without producing NaN', () => {
    const s = withInput({ avgFileLines: NaN, commentRatio: Infinity, avgFanOut: NaN })
    for (const value of Object.values(s)) {
      if (value == null) continue
      expect(Number.isFinite(value)).toBe(true)
    }
  })
})

describe('computeScores — unsafe calls', () => {
  it('costs far more when request input reaches the call', () => {
    expect(withInput({ injectionRisks: 1 }).security).toBe(60)
    expect(withInput({ unsafePatterns: 1 }).security).toBe(95)
  })
})

describe('applyAdvisories', () => {
  const vulnerable = (severity: string, count: number) =>
    Array.from({ length: count }, () => ({ ruleId: 'dependency-advisory', severity })) as Finding[]

  it('lowers security and overall, and nothing else', () => {
    const before = withInput({})
    const after = applyAdvisories(before, [...vulnerable('critical', 2), ...vulnerable('warning', 1)])
    expect(after.security).toBe(before.security! - 43)
    expect(after.overall).toBeLessThan(before.overall!)
    expect({ ...after, security: 0, overall: 0 }).toEqual({ ...before, security: 0, overall: 0 })
  })

  it('caps the penalty and ignores other findings', () => {
    const before = withInput({})
    const all = [...vulnerable('critical', 50), ...vulnerable('warning', 50)]
    expect(applyAdvisories(before, all).security).toBe(before.security! - 80)
    const other = [...vulnerable('info', 1), { ruleId: 'dependency-scan-unavailable', severity: 'warning' } as Finding]
    expect(applyAdvisories(before, other)).toEqual(before)
  })
})
