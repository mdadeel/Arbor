import type { Finding, FindingSeverity } from '@/server/analysis/types'

export const DEPENDENCY_RULE_ID = 'dependency-advisory'
export const MAX_LOCKED_DEPENDENCIES = 1000
export const MAX_DEPENDENCY_FINDINGS = 20
const MAX_EVIDENCE_ADVISORIES = 5
const MAX_SUMMARY_LENGTH = 400

export interface LockedDependency {
  name: string
  version: string
  /** Lockfile key for the package entry (used to locate a line number). */
  key?: string
}

export interface ParsedLockfile {
  dependencies: LockedDependency[]
  /** Distinct locked packages before applying the cap. */
  total: number
  truncated: boolean
}

/** Minimal subset of the OSV.dev vulnerability schema Arbor reads. */
export interface OsvVulnerability {
  id: string
  summary?: string
  details?: string
  aliases?: string[]
  severity?: Array<{ type?: string; score?: string }>
  database_specific?: { severity?: string }
  affected?: Array<{
    package?: { ecosystem?: string; name?: string }
    ranges?: Array<{ type?: string; events?: Array<{ introduced?: string; fixed?: string }> }>
  }>
}

export interface DependencyAdvisoryMatch {
  dependency: LockedDependency
  advisoryIds: readonly string[]
}

export interface BuildDependencyFindingsInput {
  lockfile: string
  lockfileText: string
  matches: readonly DependencyAdvisoryMatch[]
  advisories: ReadonlyMap<string, OsvVulnerability | null>
}

const SEVERITY_RANK: Record<FindingSeverity, number> = { critical: 0, warning: 1, info: 2 }

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function parseSemver(value: string): [number, number, number, string[]] | null {
  const match = value.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] ? match[4].split('.') : []]
}

function comparePrerelease(a: readonly string[], b: readonly string[]): number {
  if (!a.length && !b.length) return 0
  if (!a.length) return 1
  if (!b.length) return -1
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index++) {
    const left = a[index]
    const right = b[index]
    if (left === undefined) return -1
    if (right === undefined) return 1
    if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
      const diff = Number(left) - Number(right)
      if (diff) return diff < 0 ? -1 : 1
    } else if (left !== right) {
      return compareText(left, right)
    }
  }
  return 0
}

/** Compares dotted semver strings; non-semver values fall back to text order. */
function compareSemver(a: string, b: string): number {
  const left = parseSemver(a)
  const right = parseSemver(b)
  if (!left || !right) return compareText(a, b)
  if (left[0] !== right[0]) return left[0] < right[0] ? -1 : 1
  if (left[1] !== right[1]) return left[1] < right[1] ? -1 : 1
  if (left[2] !== right[2]) return left[2] < right[2] ? -1 : 1
  return comparePrerelease(left[3], right[3])
}

function derivedNameFromKey(key: string): string | null {
  const marker = 'node_modules/'
  const index = key.lastIndexOf(marker)
  if (index < 0) return null
  const name = key.slice(index + marker.length)
  return name || null
}

/**
 * Parses an npm package-lock.json / npm-shrinkwrap.json (v1, v2, or v3) into
 * distinct package@version pairs. Returns null for unreadable shapes so the
 * caller can surface an honest warning instead of silently reporting "clean".
 */
export function parseLockfileDependencies(
  content: string,
  limit = MAX_LOCKED_DEPENDENCIES
): ParsedLockfile | null {
  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>

  const found = new Map<string, LockedDependency>()
  const add = (name: string, version: string, key?: string) => {
    const cleanName = name.trim()
    const cleanVersion = version.trim()
    if (!cleanName || !cleanVersion) return
    const id = `${cleanName}@${cleanVersion}`
    if (!found.has(id)) found.set(id, { name: cleanName, version: cleanVersion, key })
  }

  const packages = record.packages
  const legacyDependencies = record.dependencies
  if (packages && typeof packages === 'object' && !Array.isArray(packages)) {
    for (const [key, value] of Object.entries(packages as Record<string, unknown>)) {
      if (!key || !value || typeof value !== 'object' || Array.isArray(value)) continue
      const entry = value as Record<string, unknown>
      if (entry.link === true) continue
      if (typeof entry.version !== 'string' || !entry.version.trim()) continue
      const derived = derivedNameFromKey(key)
      // Workspace/root entries are not installed dependencies.
      if (!derived) continue
      const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : derived
      add(name, entry.version, key)
    }
  } else if (legacyDependencies && typeof legacyDependencies === 'object' && !Array.isArray(legacyDependencies)) {
    const visit = (deps: Record<string, unknown>) => {
      for (const [name, value] of Object.entries(deps)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) continue
        const entry = value as Record<string, unknown>
        if (typeof entry.version === 'string' && entry.version.trim()) add(name, entry.version, name)
        if (entry.dependencies && typeof entry.dependencies === 'object' && !Array.isArray(entry.dependencies)) {
          visit(entry.dependencies as Record<string, unknown>)
        }
      }
    }
    visit(legacyDependencies as Record<string, unknown>)
  } else if (typeof record.lockfileVersion !== 'number') {
    return null
  }

  const all = [...found.values()].sort(
    (a, b) => compareText(a.name, b.name) || compareSemver(a.version, b.version)
  )
  const boundedLimit = Math.max(0, limit)
  const dependencies = all.slice(0, boundedLimit)
  return { dependencies, total: all.length, truncated: all.length > dependencies.length }
}

function severityFor(advisory: OsvVulnerability | null): FindingSeverity {
  if (!advisory) return 'warning'
  const raw = advisory.database_specific?.severity?.trim().toUpperCase()
  if (raw === 'CRITICAL') return 'critical'
  if (raw === 'LOW') return 'info'
  if (raw === 'HIGH' || raw === 'MODERATE' || raw === 'MEDIUM') return 'warning'
  return 'warning'
}

function fixedVersionsFor(advisory: OsvVulnerability, packageName: string): string[] {
  const target = packageName.toLowerCase()
  const fixed: string[] = []
  for (const affected of advisory.affected ?? []) {
    const name = affected.package?.name?.trim().toLowerCase()
    if (name && name !== target) continue
    for (const range of affected.ranges ?? []) {
      if (range.type && range.type.toUpperCase() !== 'SEMVER') continue
      for (const event of range.events ?? []) {
        if (typeof event.fixed === 'string' && event.fixed.trim()) fixed.push(event.fixed.trim())
      }
    }
  }
  return [...new Set(fixed)]
}

/** Smallest fixed version above the installed one, or null when none applies. */
function smallestFixAfter(fixes: readonly string[], installedVersion: string): string | null {
  if (!fixes.length) return null
  const newer = fixes.filter((fix) => compareSemver(fix, installedVersion) > 0)
  const candidates = [...(newer.length ? newer : fixes)].sort(compareSemver)
  return candidates[0] ?? null
}

function sanitizeIdPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'pkg'
}

function lineForDependency(lockfileText: string, dependency: LockedDependency): number | undefined {
  const needles = [
    dependency.key ? `"${dependency.key}"` : null,
    `"${dependency.name}":`,
  ].filter((needle): needle is string => Boolean(needle))
  for (const needle of needles) {
    const index = lockfileText.indexOf(needle)
    if (index >= 0) return lockfileText.slice(0, index).split('\n').length
  }
  return undefined
}

function summarizeAdvisory(advisory: OsvVulnerability | null, name: string, version: string, id: string): string {
  if (!advisory) {
    return `OSV.dev lists ${name}@${version} as affected by ${id} (advisory details could not be loaded).`
  }
  const lead = advisory.details?.trim().split(/\r?\n/)[0]?.trim()
  const summary = advisory.summary?.trim() || lead || 'No summary was provided by the advisory.'
  return summary.length > MAX_SUMMARY_LENGTH ? `${summary.slice(0, MAX_SUMMARY_LENGTH - 3)}...` : summary
}

/** Builds grouped, severity-ordered findings from OSV advisory matches. */
export function buildDependencyFindings(input: BuildDependencyFindingsInput): Finding[] {
  const groups = input.matches
    .filter((match) => match.advisoryIds.length > 0)
    .map((match) => {
      const advisoryIds = [...new Set(match.advisoryIds)].sort(compareText)
      const advisories = advisoryIds.map((id) => ({ id, detail: input.advisories.get(id) ?? null }))
      const severity = advisories.reduce<FindingSeverity>((worst, item) => {
        const current = severityFor(item.detail)
        return SEVERITY_RANK[current] < SEVERITY_RANK[worst] ? current : worst
      }, 'info')
      const fixes = advisories.map((item) =>
        item.detail
          ? smallestFixAfter(fixedVersionsFor(item.detail, match.dependency.name), match.dependency.version)
          : null
      )
      const fixedCandidates = fixes.filter((fix): fix is string => Boolean(fix)).sort(compareSemver)
      const recommendedFix = fixedCandidates[fixedCandidates.length - 1] ?? null
      const allHaveFix = fixes.length > 0 && fixes.every(Boolean)
      return { match, advisoryIds, advisories, severity, fixes, recommendedFix, allHaveFix }
    })
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        compareText(a.match.dependency.name, b.match.dependency.name) ||
        compareSemver(a.match.dependency.version, b.match.dependency.version)
    )

  const limited = groups.slice(0, MAX_DEPENDENCY_FINDINGS)
  const findings: Finding[] = limited.map(
    ({ match, advisoryIds, advisories, severity, fixes, recommendedFix, allHaveFix }) => {
      const { name, version } = match.dependency
      const detail = [
        summarizeAdvisory(advisories[0].detail, name, version, advisoryIds[0]),
        advisories.length > 1
          ? `${advisories.length} advisories listed (${advisoryIds.join(', ')}).`
          : `Advisory: ${advisoryIds[0]}.`,
        `Installed version: ${version}.`,
        recommendedFix ? `Fixed in ${recommendedFix}.` : 'No fixed version is listed.',
        'Source: OSV.dev.',
      ]
        .filter(Boolean)
        .join(' ')

      const evidence = advisories.slice(0, MAX_EVIDENCE_ADVISORIES).map((item, index) => {
        const aliases = (item.detail?.aliases ?? []).filter((alias) => alias !== item.id)
        const aliasSuffix = aliases.length ? ` (${aliases.slice(0, 3).join(', ')})` : ''
        if (!item.detail) {
          return `${item.id}${aliasSuffix} - details unavailable at https://osv.dev/vulnerability/${item.id}`
        }
        const fixed = fixes[index]
        return `${item.id}${aliasSuffix}${fixed ? ` - fixed in ${fixed}` : ''}`
      })
      if (advisories.length > MAX_EVIDENCE_ADVISORIES) {
        evidence.push(`+${advisories.length - MAX_EVIDENCE_ADVISORIES} more advisory(ies)`)
      }

      let recommendation: string
      if (recommendedFix && allHaveFix) {
        recommendation = `Upgrade ${name} to ${recommendedFix} or later, refresh the lockfile, and rerun the scan.`
      } else if (recommendedFix) {
        recommendation = `Upgrade ${name} to ${recommendedFix} or later for the advisories with a fix; some advisories have no fixed version, so review those individually.`
      } else {
        recommendation = `No fixed version is listed for these advisories; review them and consider replacing or removing ${name}.`
      }

      const line = lineForDependency(input.lockfileText, match.dependency)
      return {
        id: `dependency-advisory-${sanitizeIdPart(name)}-${sanitizeIdPart(version)}`,
        ruleId: DEPENDENCY_RULE_ID,
        category: 'security',
        severity,
        title: `${name}@${version} has ${advisoryIds.length} known ${advisoryIds.length === 1 ? 'vulnerability' : 'vulnerabilities'}`,
        detail,
        recommendation,
        confidence: 'high',
        evidence,
        file: input.lockfile,
        ...(line ? { line } : {}),
        count: advisoryIds.length,
      } satisfies Finding
    }
  )

  if (groups.length > limited.length) {
    const remaining = groups.length - limited.length
    findings.push({
      id: 'dependency-advisory-more',
      ruleId: DEPENDENCY_RULE_ID,
      category: 'security',
      severity: 'info',
      title: `${remaining} more vulnerable package(s) not listed`,
      detail: `The report lists the ${limited.length} highest-severity vulnerable packages from this lockfile. Upgrade those first, then rerun the scan to surface the rest.`,
      recommendation: 'Upgrade the listed packages first, then rerun the analysis to see remaining advisories.',
      confidence: 'high',
      count: remaining,
    })
  }
  return findings
}

export function dependencyUnavailableFinding(reason: string): Finding {
  return {
    id: 'dependency-scan-unavailable',
    ruleId: 'dependency-scan-unavailable',
    category: 'analysis',
    severity: 'warning',
    title: 'Dependency vulnerability check unavailable',
    detail: `OSV.dev could not be queried (${reason}). Locked dependencies were not checked for known vulnerabilities; no dependency finding does not mean dependencies are clean.`,
    recommendation: 'Retry the analysis later; if this persists, check outbound access to api.osv.dev from the analysis worker.',
    confidence: 'high',
  }
}

export function dependencyTruncatedFinding(total: number, checked: number): Finding {
  return {
    id: 'dependency-scan-truncated',
    ruleId: 'dependency-scan-truncated',
    category: 'analysis',
    severity: 'info',
    title: 'Dependency vulnerability scan capped',
    detail: `Checked the first ${checked} of ${total} locked packages against OSV.dev. Prune or split the lockfile to cover the rest.`,
    recommendation: 'Prune unused dependencies or split the repository to keep the lockfile under the scan limit.',
    confidence: 'high',
  }
}
