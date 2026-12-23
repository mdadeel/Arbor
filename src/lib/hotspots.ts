import type { FileComplexityEntry, Finding, HotspotEntry } from '@/server/analysis/types'

export const HOTSPOT_RULE_ID = 'hotspot-churn-complexity'
export const MAX_HOTSPOTS = 10

export interface GitChurnEntry {
  file: string
  commits: number
  linesChanged: number
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Parses `git log --numstat --format=@@@%H` output into per-file churn.
 * A file is counted once per commit even if numstat emits it twice.
 */
export function parseGitLogNumstat(output: string): GitChurnEntry[] {
  const stats = new Map<string, { commits: number; linesChanged: number }>()
  let seenInCommit = new Set<string>()
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.replace(/\r$/, '')
    if (line.startsWith('@@@')) {
      seenInCommit = new Set<string>()
      continue
    }
    const match = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/)
    if (!match) continue
    const file = match[3].trim()
    if (!file) continue
    const added = match[1] === '-' ? 0 : Number(match[1])
    const deleted = match[2] === '-' ? 0 : Number(match[2])
    const entry = stats.get(file) ?? { commits: 0, linesChanged: 0 }
    if (!seenInCommit.has(file)) {
      entry.commits += 1
      seenInCommit.add(file)
    }
    entry.linesChanged += added + deleted
    stats.set(file, entry)
  }
  return [...stats.entries()]
    .map(([file, entry]) => ({ file, commits: entry.commits, linesChanged: entry.linesChanged }))
    .sort((a, b) => compareText(a.file, b.file))
}

function tierFor(commits: number, complexity: number): HotspotEntry['tier'] {
  if (commits >= 5 && complexity >= 15) return 'high'
  if (commits >= 3 && complexity >= 8) return 'medium'
  return 'low'
}

/** Joins git churn with parsed-file complexity and ranks by churn × complexity. */
export function buildHotspots(input: {
  churn: readonly GitChurnEntry[]
  complexities: readonly FileComplexityEntry[]
  limit?: number
}): HotspotEntry[] {
  const churnByFile = new Map<string, GitChurnEntry>()
  for (const entry of input.churn) {
    if (!entry.file || entry.commits <= 0) continue
    churnByFile.set(entry.file, entry)
  }

  const hotspots: HotspotEntry[] = []
  for (const file of input.complexities) {
    const churn = churnByFile.get(file.file)
    if (!churn) continue
    const score = churn.commits * file.cyclomaticComplexity
    if (score <= 0) continue
    hotspots.push({
      file: file.file,
      churn: churn.commits,
      linesChanged: churn.linesChanged,
      cyclomaticComplexity: file.cyclomaticComplexity,
      loc: file.loc,
      score,
      tier: tierFor(churn.commits, file.cyclomaticComplexity),
    })
  }

  hotspots.sort(
    (a, b) =>
      b.score - a.score ||
      b.churn - a.churn ||
      b.cyclomaticComplexity - a.cyclomaticComplexity ||
      compareText(a.file, b.file)
  )
  const limit = Math.max(0, input.limit ?? MAX_HOTSPOTS)
  return hotspots.slice(0, limit)
}

/** One summary finding for the top hotspot, or null when no hotspots exist. */
export function hotspotFinding(hotspots: readonly HotspotEntry[]): Finding | null {
  const top = hotspots[0]
  if (!top) return null
  const listed = hotspots.slice(0, 3)
  return {
    id: HOTSPOT_RULE_ID,
    ruleId: HOTSPOT_RULE_ID,
    category: 'techDebt',
    severity: top.tier === 'high' ? 'warning' : 'info',
    title: `Frequent changes in complex file: ${top.file}`,
    detail: [
      'Top churn × complexity hotspots from recent git history (up to 100 commits):',
      ...listed.map(
        (hotspot) =>
          `${hotspot.file} — ${hotspot.churn} commit(s) × complexity ${hotspot.cyclomaticComplexity} = ${hotspot.score}.`
      ),
      'Hotspot scores are a prioritization aid, not a correctness or security verdict. Source: local git history + AST complexity.',
    ].join(' '),
    recommendation: `Add tests and consider refactoring ${top.file} before changing it, and split large functions to reduce change risk.`,
    confidence: 'medium',
    file: top.file,
    count: hotspots.length,
    evidence: hotspots
      .slice(0, 5)
      .map(
        (hotspot) =>
          `${hotspot.file}: ${hotspot.churn} commits, complexity ${hotspot.cyclomaticComplexity}, ${hotspot.loc} LOC, score ${hotspot.score} (${hotspot.tier})`
      ),
  }
}
