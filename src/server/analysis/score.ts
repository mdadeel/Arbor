import { DEPENDENCY_RULE_ID } from '@/lib/dependency-audit'
import type { Finding, ScoreValue, Scores } from './types'

export interface ScoreInput {
  avgFileLines: number
  topLevelDirs: number
  entryPoints: number
  configFiles: number
  circularDeps: number
  hugeFiles: number
  unusedDeps: number
  deadExports: number
  anyTypes: number
  consoleLogs: number
  clientRatio: number // client react files / react files
  imgTags: number
  hasNextImage: boolean
  readme: boolean
  /** Size of the README in bytes; presence alone says nothing about content. */
  readmeBytes: number
  commentRatio: number
  jsdocCount: number
  /** High-confidence credential hits outside test/example paths. */
  secrets: number
  /** Lower-confidence credential hits (name heuristics, fixtures). */
  weakSecrets: number
  /** Request input passed straight to eval, a shell, or SQL. */
  injectionRisks: number
  /** The same calls with a value whose origin is unknown, and disabled TLS checks. */
  unsafePatterns: number
  missingEnvDocs: number
  hasEnvExample: boolean
  dsComponentFiles: number
  dsTokens: boolean
  dsHardcodedColors: number
  dsVariantRatio: number
  /** Files the AST pipeline actually parsed. Zero means nothing was read. */
  analyzedFiles: number
  /** React files seen, used to decide whether a client/server split is measurable. */
  reactFiles: number
  /** Mean outgoing local imports per module — a coupling signal from the import graph. */
  avgFanOut: number
}

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0)
const count = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)
const ratio = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0)

/**
 * Relative weights. `overall` renormalizes over whichever dimensions were actually
 * measurable, so a dimension is never silently worth 100 points for a repository the
 * engine could not inspect.
 */
const WEIGHTS = {
  architecture: 0.22,
  techDebt: 0.2,
  security: 0.25,
  documentation: 0.11,
  performance: 0.11,
  designSystem: 0.11,
} as const

function overallScore(scores: Omit<Scores, 'overall'>): ScoreValue {
  let weightedTotal = 0
  let weightSum = 0
  for (const key of Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]) {
    const value = scores[key]
    if (value == null) continue
    weightedTotal += value * WEIGHTS[key]
    weightSum += WEIGHTS[key]
  }
  return weightSum > 0 ? clamp(weightedTotal / weightSum) : null
}

export function computeScores(i: ScoreInput): Scores {
  const entryPoints = count(i.entryPoints)
  const topLevelDirs = count(i.topLevelDirs)
  const configFiles = count(i.configFiles)
  const avgFileLines = count(i.avgFileLines)
  const circularDeps = count(i.circularDeps)
  const hugeFiles = count(i.hugeFiles)
  const unusedDeps = count(i.unusedDeps)
  const deadExports = count(i.deadExports)
  const anyTypes = count(i.anyTypes)
  const consoleLogs = count(i.consoleLogs)
  const clientRatio = ratio(i.clientRatio)
  const imgTags = count(i.imgTags)
  const commentRatio = ratio(i.commentRatio)
  const jsdocCount = count(i.jsdocCount)
  const secrets = count(i.secrets)
  const weakSecrets = count(i.weakSecrets)
  const missingEnvDocs = count(i.missingEnvDocs)
  const dsComponentFiles = count(i.dsComponentFiles)
  const dsHardcodedColors = count(i.dsHardcodedColors)
  const dsVariantRatio = ratio(i.dsVariantRatio)
  const analyzedFiles = count(i.analyzedFiles)
  const reactFiles = count(i.reactFiles)
  const avgFanOut = count(i.avgFanOut)

  // --- Architecture: repository shape plus import-graph coupling ---------------
  let architecture = 100
  if (entryPoints === 0 && topLevelDirs > 0) architecture -= 15
  if (configFiles === 0) architecture -= 15
  else if (configFiles < 2 && topLevelDirs > 4) architecture -= 5
  if (avgFileLines > 160) architecture -= Math.min(20, Math.round((avgFileLines - 160) / 10))
  if (topLevelDirs > 12) architecture -= 10
  if (circularDeps > 0) architecture -= Math.min(15, circularDeps * 5)
  // Previously the import graph was built and then ignored except for cycles.
  if (avgFanOut > 8) architecture -= Math.min(10, Math.round(avgFanOut - 8))
  if (hugeFiles > 0) architecture -= Math.min(10, hugeFiles * 2)

  // --- Tech debt: requires parsed source, so it is not scored without it --------
  let techDebt = 100
  techDebt -= Math.min(35, circularDeps * 8)
  techDebt -= Math.min(20, hugeFiles * 5)
  techDebt -= Math.min(25, unusedDeps * 5)
  techDebt -= Math.min(20, deadExports * 4)
  techDebt -= anyTypes > 25 ? 10 : anyTypes > 10 ? 5 : 0
  techDebt -= consoleLogs > 20 ? 5 : consoleLogs > 5 ? 3 : 0

  // --- Performance: a narrow static proxy, only scored when it has input -------
  // There is no runtime measurement here; the only honest signals are the
  // client/server split and image handling, so the dimension stays null when
  // neither is present rather than defaulting to a free 100.
  let performance = 100
  if (clientRatio > 0.85) performance -= 15
  else if (clientRatio > 0.6) performance -= 10
  if (i.hasNextImage && imgTags > 0) performance -= Math.min(15, imgTags * 2)
  else if (imgTags > 0) performance -= Math.min(10, imgTags)

  // --- Documentation: content, not merely a file that exists -------------------
  let documentation = 0
  // A README under ~400 bytes is a title and little else.
  if (i.readme) documentation += i.readmeBytes >= 400 ? 45 : 20
  documentation += Math.min(30, Math.round((commentRatio / 0.12) * 30))
  if (analyzedFiles > 0) {
    // Scaled by codebase size: five JSDoc blocks is thorough in a tiny project and
    // negligible in a large one. The old rule jumped straight to a near-max bonus.
    documentation += Math.min(25, Math.round((jsdocCount / analyzedFiles) * 100))
  }

  // --- Security: credential exposure dominates; env hygiene is a minor signal --
  let security = 100
  // `secrets` counts only high-confidence provider-format hits outside test and
  // example paths, so the first one can be costly: a committed live key is close to
  // worst case for a static audit. Non-saturating, unlike the old 2-vs-200 tie.
  if (secrets > 0) security -= Math.min(90, 60 + (secrets - 1) * 15)
  security -= Math.min(10, weakSecrets * 2)
  security -= Math.min(80, count(i.injectionRisks) * 40)
  security -= Math.min(20, count(i.unsafePatterns) * 5)
  // An undocumented env var is hygiene, not a vulnerability. It used to cost 40.
  if (missingEnvDocs > 0) security -= Math.min(10, Math.ceil(missingEnvDocs / 4) * 2)
  if (!i.hasEnvExample) security -= 5

  // --- Design system: only meaningful for projects that have components --------
  let designSystem = 35
  if (i.dsTokens) designSystem += 35
  designSystem += Math.round(dsVariantRatio * 30)
  designSystem -= Math.min(25, dsHardcodedColors * 2)

  // A dimension is scored only where the evidence for it exists.
  const measured = {
    architecture: true,
    techDebt: analyzedFiles > 0,
    security: true,
    documentation: true,
    performance: reactFiles > 0 || imgTags > 0,
    designSystem: dsComponentFiles > 0,
  }
  const values: Record<keyof typeof WEIGHTS, number> = {
    architecture: clamp(architecture),
    techDebt: clamp(techDebt),
    security: clamp(security),
    documentation: clamp(documentation),
    performance: clamp(performance),
    designSystem: clamp(designSystem),
  }

  const score = (key: keyof typeof WEIGHTS): ScoreValue => (measured[key] ? values[key] : null)

  const scores = {
    architecture: score('architecture'),
    techDebt: score('techDebt'),
    performance: score('performance'),
    documentation: score('documentation'),
    security: score('security'),
    designSystem: score('designSystem'),
  }
  return { ...scores, overall: overallScore(scores) }
}

/** Vulnerable packages lower security, and overall with it. Capped so they cannot hide what the code itself scores. */
export function applyAdvisories(scores: Scores, findings: readonly Finding[]): Scores {
  if (scores.security == null) return scores
  const packages = (severity: string) =>
    findings.filter((finding) => finding.ruleId === DEPENDENCY_RULE_ID && finding.severity === severity).length
  const penalty = Math.min(60, packages('critical') * 20) + Math.min(20, packages('warning') * 3)
  if (penalty === 0) return scores
  const next = { ...scores, security: clamp(scores.security - penalty) }
  return { ...next, overall: overallScore(next) }
}
