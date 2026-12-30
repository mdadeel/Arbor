// Dependency vulnerability lookup via OSV.dev. Runs in the analysis worker
// after the pure static engine so runAnalysis stays offline and deterministic.
import { disabledRuleIds, loadArborConfig } from '@/server/analysis/config'
import { enrichFinding } from '@/server/analysis/finding-guidance'
import { readText, repoEntryExists, resolveRepoFile } from '@/server/analysis/walk'
import type { Finding } from '@/server/analysis/types'
import {
  buildDependencyFindings,
  dependencyTruncatedFinding,
  dependencyUnavailableFinding,
  parseLockfileDependencies,
  type LockedDependency,
  type OsvVulnerability,
} from '@/lib/dependency-audit'

export const OSV_TIMEOUT_MS = 10_000
export const MAX_LOCKFILE_BYTES = 8 * 1024 * 1024

const MAX_RESPONSE_CHARS = 2 * 1024 * 1024
const OSV_BATCH_URL = 'https://api.osv.dev/v1/querybatch'
const OSV_VULN_URL = 'https://api.osv.dev/v1/vulns'
const QUERY_BATCH_SIZE = 200
const DETAIL_CONCURRENCY = 4
const LOCKFILE_CANDIDATES = ['package-lock.json', 'npm-shrinkwrap.json'] as const

type FetchResult = { ok: true; data: unknown } | { ok: false; reason: string }

type BatchResult =
  | { ok: true; matches: Array<{ dependency: LockedDependency; advisoryIds: string[] }> }
  | { ok: false; reason: string }

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

async function fetchJson(url: string, init: RequestInit, timeoutMs: number): Promise<FetchResult> {
  if (timeoutMs <= 0) return { ok: false, reason: 'timed out' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const text = await response.text()
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}` }
    if (text.length > MAX_RESPONSE_CHARS) return { ok: false, reason: 'response too large' }
    try {
      return { ok: true, data: JSON.parse(text) }
    } catch {
      return { ok: false, reason: 'unreadable response' }
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return { ok: false, reason: 'timed out' }
    return { ok: false, reason: 'network error' }
  } finally {
    clearTimeout(timer)
  }
}

async function queryAdvisories(dependencies: readonly LockedDependency[], deadline: number): Promise<BatchResult> {
  const matches: Array<{ dependency: LockedDependency; advisoryIds: string[] }> = []
  for (let offset = 0; offset < dependencies.length; offset += QUERY_BATCH_SIZE) {
    const chunk = dependencies.slice(offset, offset + QUERY_BATCH_SIZE)
    const remaining = deadline - Date.now()
    if (remaining <= 0) return { ok: false, reason: 'timed out' }
    const result = await fetchJson(
      OSV_BATCH_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queries: chunk.map((dependency) => ({
            version: dependency.version,
            package: { name: dependency.name, ecosystem: 'npm' },
          })),
        }),
      },
      remaining
    )
    if (!result.ok) return { ok: false, reason: result.reason }
    const results = (result.data as { results?: unknown } | null)?.results
    if (!Array.isArray(results) || results.length !== chunk.length) {
      return { ok: false, reason: 'unexpected response' }
    }
    results.forEach((entry, index) => {
      const vulns = (entry as { vulns?: unknown } | null)?.vulns
      if (!Array.isArray(vulns)) return
      const ids = [
        ...new Set(
          vulns
            .map((vuln) => ((vuln as { id?: unknown } | null)?.id))
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
        ),
      ].sort(compareText)
      if (ids.length > 0) matches.push({ dependency: chunk[index], advisoryIds: ids })
    })
  }
  return { ok: true, matches }
}

async function fetchAdvisoryDetails(
  ids: readonly string[],
  deadline: number
): Promise<Map<string, OsvVulnerability | null>> {
  const details = new Map<string, OsvVulnerability | null>()
  let cursor = 0
  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++]
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        details.set(id, null)
        continue
      }
      const result = await fetchJson(
        `${OSV_VULN_URL}/${encodeURIComponent(id)}`,
        { headers: { Accept: 'application/json' } },
        remaining
      )
      const data =
        result.ok && result.data && typeof result.data === 'object' && !Array.isArray(result.data)
          ? (result.data as OsvVulnerability)
          : null
      details.set(id, data && typeof data.id === 'string' ? data : null)
    }
  }
  await Promise.all(Array.from({ length: Math.min(DETAIL_CONCURRENCY, ids.length) }, worker))
  return details
}

export interface DependencyScanOptions {
  /** Total network budget in milliseconds. Defaults to OSV_TIMEOUT_MS. */
  timeoutMs?: number
}

/**
 * Checks the repository's npm lockfile against OSV.dev. Network failures are
 * reported as an analysis warning finding rather than failing the scan.
 */
export async function scanDependencyVulnerabilities(
  repoDir: string,
  options: DependencyScanOptions = {}
): Promise<Finding[]> {
  const timeoutMs = Math.max(0, options.timeoutMs ?? OSV_TIMEOUT_MS)
  const lockfile = LOCKFILE_CANDIDATES.find((name) => repoEntryExists(repoDir, name))
  if (!lockfile) return []

  const { config } = loadArborConfig(repoDir)
  const disabled = disabledRuleIds(config)
  const finalize = (findings: Finding[]) =>
    findings
      .filter((finding) => !disabled.has(finding.ruleId ?? finding.id))
      .map((finding) => enrichFinding(finding))

  const lockfilePath = resolveRepoFile(repoDir, lockfile)
  if (lockfilePath == null) {
    return finalize([dependencyUnavailableFinding(`${lockfile} is unreadable or a link that points outside the repository`)])
  }
  const text = readText(lockfilePath, MAX_LOCKFILE_BYTES)
  if (text == null) {
    return finalize([dependencyUnavailableFinding(`${lockfile} is larger than 8 MiB or unreadable`)])
  }
  const parsed = parseLockfileDependencies(text)
  if (!parsed) {
    return finalize([dependencyUnavailableFinding(`${lockfile} is not a readable npm lockfile`)])
  }

  const findings: Finding[] = []
  if (parsed.truncated) {
    findings.push(dependencyTruncatedFinding(parsed.total, parsed.dependencies.length))
  }
  if (parsed.dependencies.length === 0) return finalize(findings)

  const deadline = Date.now() + timeoutMs
  const batch = await queryAdvisories(parsed.dependencies, deadline)
  if (!batch.ok) {
    findings.push(dependencyUnavailableFinding(batch.reason))
    return finalize(findings)
  }

  const uniqueIds = [...new Set(batch.matches.flatMap((match) => match.advisoryIds))].sort(compareText)
  const details = uniqueIds.length
    ? await fetchAdvisoryDetails(uniqueIds, deadline)
    : new Map<string, OsvVulnerability | null>()
  findings.push(
    ...buildDependencyFindings({
      lockfile,
      lockfileText: text,
      matches: batch.matches,
      advisories: details,
    })
  )
  return finalize(findings)
}
