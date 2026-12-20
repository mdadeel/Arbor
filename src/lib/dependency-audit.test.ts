import { describe, expect, it } from 'vitest'
import {
  buildDependencyFindings,
  dependencyTruncatedFinding,
  dependencyUnavailableFinding,
  parseLockfileDependencies,
  type LockedDependency,
  type OsvVulnerability,
} from './dependency-audit'

const lockfileV3 = JSON.stringify(
  {
    name: 'app',
    lockfileVersion: 3,
    packages: {
      '': { name: 'app', version: '1.0.0' },
      'node_modules/lodash': { version: '4.17.20' },
      'node_modules/@scope/pkg': { version: '1.2.3' },
      'node_modules/a/node_modules/lodash': { version: '4.17.20' },
      'node_modules/aliased': { name: 'real-pkg', version: '2.0.0' },
      'node_modules/link-pkg': { link: true, resolved: 'packages/link-pkg' },
      'node_modules/no-version': {},
      'packages/workspace': { name: 'workspace', version: '0.1.0' },
    },
  },
  null,
  2
)

const lockfileV1 = JSON.stringify({
  name: 'app',
  lockfileVersion: 1,
  dependencies: {
    lodash: { version: '4.17.20' },
    parent: {
      version: '1.0.0',
      dependencies: {
        child: { version: '0.2.0' },
        sub: { version: '2.0.0', dependencies: { deep: { version: '0.0.1' } } },
      },
    },
  },
})

describe('parseLockfileDependencies', () => {
  it('reads installed packages from a v2/v3 lockfile, deduping name@version', () => {
    const parsed = parseLockfileDependencies(lockfileV3)
    expect(parsed).toEqual({
      dependencies: [
        { name: '@scope/pkg', version: '1.2.3', key: 'node_modules/@scope/pkg' },
        { name: 'lodash', version: '4.17.20', key: 'node_modules/lodash' },
        { name: 'real-pkg', version: '2.0.0', key: 'node_modules/aliased' },
      ],
      total: 3,
      truncated: false,
    })
  })

  it('walks nested v1 dependencies', () => {
    const parsed = parseLockfileDependencies(lockfileV1)
    expect(parsed?.dependencies.map((dep) => `${dep.name}@${dep.version}`)).toEqual([
      'child@0.2.0',
      'deep@0.0.1',
      'lodash@4.17.20',
      'parent@1.0.0',
      'sub@2.0.0',
    ])
    expect(parsed?.truncated).toBe(false)
  })

  it('returns null for invalid JSON or unknown file shapes', () => {
    expect(parseLockfileDependencies('{ nope')).toBeNull()
    expect(parseLockfileDependencies('[]')).toBeNull()
    expect(parseLockfileDependencies('{}')).toBeNull()
    expect(parseLockfileDependencies('{ "name": "app" }')).toBeNull()
  })

  it('accepts an empty lockfile with no installed packages', () => {
    expect(parseLockfileDependencies('{ "lockfileVersion": 3, "packages": { "": {} } }')).toEqual({
      dependencies: [],
      total: 0,
      truncated: false,
    })
  })

  it('caps the package list and reports the pre-cap total', () => {
    const packages: Record<string, { version: string }> = {}
    for (let index = 1; index <= 5; index++) {
      packages[`node_modules/pkg-${index}`] = { version: '1.0.0' }
    }
    const parsed = parseLockfileDependencies(JSON.stringify({ lockfileVersion: 3, packages }), 3)
    expect(parsed?.dependencies).toHaveLength(3)
    expect(parsed?.total).toBe(5)
    expect(parsed?.truncated).toBe(true)
  })
})

function advisory(overrides: Partial<OsvVulnerability> = {}): OsvVulnerability {
  return {
    id: 'GHSA-xxxx',
    summary: 'Prototype pollution in lodash',
    aliases: ['CVE-2021-23337'],
    database_specific: { severity: 'HIGH' },
    affected: [
      {
        package: { ecosystem: 'npm', name: 'lodash' },
        ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '4.17.21' }] }],
      },
    ],
    ...overrides,
  }
}

const lodash = (version = '4.17.20'): LockedDependency => ({
  name: 'lodash',
  version,
  key: 'node_modules/lodash',
})

describe('buildDependencyFindings', () => {
  const lockfileText = JSON.stringify(
    { lockfileVersion: 3, packages: { '': {}, 'node_modules/lodash': { version: '4.17.20' } } },
    null,
    2
  )

  it('creates one enriched-ready finding per vulnerable package with fixed version and advisory evidence', () => {
    const findings = buildDependencyFindings({
      lockfile: 'package-lock.json',
      lockfileText,
      matches: [{ dependency: lodash(), advisoryIds: ['GHSA-xxxx'] }],
      advisories: new Map([['GHSA-xxxx', advisory()]]),
    })

    expect(findings).toHaveLength(1)
    const finding = findings[0]
    expect(finding).toMatchObject({
      id: 'dependency-advisory-lodash-4.17.20',
      ruleId: 'dependency-advisory',
      category: 'security',
      severity: 'warning',
      title: 'lodash@4.17.20 has 1 known vulnerability',
      confidence: 'high',
      file: 'package-lock.json',
      line: 5,
      count: 1,
    })
    expect(finding.detail).toContain('Prototype pollution in lodash')
    expect(finding.detail).toContain('Fixed in 4.17.21')
    expect(finding.detail).toContain('GHSA-xxxx')
    expect(finding.recommendation).toContain('Upgrade lodash to 4.17.21 or later')
    expect(finding.evidence?.[0]).toContain('GHSA-xxxx')
    expect(finding.evidence?.[0]).toContain('CVE-2021-23337')
    expect(finding.evidence?.[0]).toContain('fixed in 4.17.21')
  })

  it('groups multiple advisories, keeps the worst severity, and recommends the highest required fix', () => {
    const critical = advisory({
      id: 'GHSA-critical',
      database_specific: { severity: 'CRITICAL' },
      affected: [
        {
          package: { ecosystem: 'npm', name: 'lodash' },
          ranges: [
            {
              type: 'SEMVER',
              events: [
                { introduced: '0' },
                { fixed: '4.17.21' },
                { introduced: '5.0.0' },
                { fixed: '5.0.1' },
              ],
            },
          ],
        },
      ],
    })
    const moderate = advisory({
      id: 'GHSA-moderate',
      database_specific: { severity: 'MODERATE' },
      affected: [
        {
          package: { ecosystem: 'npm', name: 'lodash' },
          ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '4.18.0' }] }],
        },
      ],
    })

    const findings = buildDependencyFindings({
      lockfile: 'package-lock.json',
      lockfileText,
      matches: [{ dependency: lodash(), advisoryIds: ['GHSA-moderate', 'GHSA-critical'] }],
      advisories: new Map([
        ['GHSA-critical', critical],
        ['GHSA-moderate', moderate],
      ]),
    })

    expect(findings).toHaveLength(1)
    expect(findings[0].severity).toBe('critical')
    expect(findings[0].title).toBe('lodash@4.17.20 has 2 known vulnerabilities')
    expect(findings[0].detail).toContain('2 advisories listed')
    expect(findings[0].recommendation).toContain('Upgrade lodash to 4.18.0 or later')
  })

  it.each([
    ['CRITICAL', 'critical'],
    ['HIGH', 'warning'],
    ['MODERATE', 'warning'],
    ['LOW', 'info'],
    [undefined, 'warning'],
  ])('maps advisory severity %s to %s', (raw, expected) => {
    const findings = buildDependencyFindings({
      lockfile: 'package-lock.json',
      lockfileText,
      matches: [{ dependency: lodash(), advisoryIds: ['GHSA-xxxx'] }],
      advisories: new Map([
        ['GHSA-xxxx', advisory({ database_specific: raw ? { severity: raw } : {} })],
      ]),
    })
    expect(findings[0].severity).toBe(expected)
  })

  it('falls back cleanly when a fixed version or advisory detail is missing', () => {
    const noFix = advisory({ affected: [{ package: { ecosystem: 'npm', name: 'lodash' } }] })
    const findings = buildDependencyFindings({
      lockfile: 'package-lock.json',
      lockfileText,
      matches: [{ dependency: lodash(), advisoryIds: ['GHSA-nofix'] }],
      advisories: new Map([['GHSA-nofix', noFix]]),
    })
    expect(findings[0].detail).toContain('No fixed version is listed')
    expect(findings[0].recommendation).toContain('No fixed version is listed')

    const unavailable = buildDependencyFindings({
      lockfile: 'package-lock.json',
      lockfileText,
      matches: [{ dependency: lodash(), advisoryIds: ['GHSA-missing'] }],
      advisories: new Map([['GHSA-missing', null]]),
    })
    expect(unavailable[0].severity).toBe('warning')
    expect(unavailable[0].detail).toContain('GHSA-missing')
    expect(unavailable[0].detail).toContain('could not be loaded')
    expect(unavailable[0].evidence?.[0]).toContain('details unavailable')
  })

  it('orders by severity, caps listed packages, and reports overflow', () => {
    const matches = Array.from({ length: 22 }, (_, index) => ({
      dependency: {
        name: `pkg-${String(index + 1).padStart(2, '0')}`,
        version: '1.0.0',
        key: `node_modules/pkg-${String(index + 1).padStart(2, '0')}`,
      },
      advisoryIds: [`GHSA-${index + 1}`],
    }))
    const advisories = new Map<string, OsvVulnerability>()
    for (let index = 1; index <= 22; index++) {
      const name = `pkg-${String(index).padStart(2, '0')}`
      advisories.set(
        `GHSA-${index}`,
        advisory({
          id: `GHSA-${index}`,
          database_specific: { severity: index === 22 ? 'CRITICAL' : 'LOW' },
          affected: [{ package: { ecosystem: 'npm', name }, ranges: [] }],
        })
      )
    }

    const findings = buildDependencyFindings({
      lockfile: 'package-lock.json',
      lockfileText: '{}',
      matches,
      advisories,
    })

    expect(findings).toHaveLength(21)
    expect(findings[0].title).toBe('pkg-22@1.0.0 has 1 known vulnerability')
    expect(findings[20]).toMatchObject({
      id: 'dependency-advisory-more',
      severity: 'info',
      title: '2 more vulnerable package(s) not listed',
      count: 2,
    })
  })

  it('produces stable analysis findings for unavailable and truncated scans', () => {
    expect(dependencyUnavailableFinding('HTTP 503')).toMatchObject({
      id: 'dependency-scan-unavailable',
      ruleId: 'dependency-scan-unavailable',
      category: 'analysis',
      severity: 'warning',
    })
    expect(dependencyUnavailableFinding('HTTP 503').detail).toContain('HTTP 503')
    expect(dependencyTruncatedFinding(1200, 1000)).toMatchObject({
      id: 'dependency-scan-truncated',
      ruleId: 'dependency-scan-truncated',
      category: 'analysis',
      severity: 'info',
    })
  })
})
