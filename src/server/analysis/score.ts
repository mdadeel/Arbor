import type { Scores } from './types'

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
  commentRatio: number
  jsdocCount: number
  secrets: number
  missingEnvDocs: number
  hasEnvExample: boolean
  dsComponentFiles: number
  dsTokens: boolean
  dsHardcodedColors: number
  dsVariantRatio: number
}

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0)
const count = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)
const ratio = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0)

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
  const missingEnvDocs = count(i.missingEnvDocs)
  const dsComponentFiles = count(i.dsComponentFiles)
  const dsHardcodedColors = count(i.dsHardcodedColors)
  const dsVariantRatio = ratio(i.dsVariantRatio)

  let architecture = 100
  if (entryPoints === 0 && topLevelDirs > 0) architecture -= 15
  if (configFiles === 0) architecture -= 15
  else if (configFiles < 2 && topLevelDirs > 4) architecture -= 5
  if (avgFileLines > 160) architecture -= Math.min(20, Math.round((avgFileLines - 160) / 10))
  if (topLevelDirs > 12) architecture -= 10
  if (circularDeps > 0) architecture -= Math.min(15, circularDeps * 5)

  let techDebt = 100
  techDebt -= Math.min(35, circularDeps * 8)
  techDebt -= Math.min(20, hugeFiles * 5)
  techDebt -= Math.min(25, unusedDeps * 5)
  techDebt -= Math.min(20, deadExports * 4)
  techDebt -= anyTypes > 25 ? 10 : anyTypes > 10 ? 5 : 0
  techDebt -= consoleLogs > 20 ? 5 : consoleLogs > 5 ? 3 : 0

  let performance = 100
  // Client component penalty is calibrated for hybrid/SSR frameworks
  if (clientRatio > 0.85) performance -= 15
  else if (clientRatio > 0.6) performance -= 10
  if (i.hasNextImage && imgTags > 0) performance -= Math.min(15, imgTags * 2)

  let documentation = 0
  if (i.readme) documentation += 50
  documentation += Math.min(25, Math.round((commentRatio / 0.12) * 25))
  if (jsdocCount > 0) documentation += Math.min(25, Math.max(15, jsdocCount * 5))

  let security = 100
  if (secrets === 1) security = 40
  else if (secrets > 1) security = 15
  if (missingEnvDocs > 12) security -= 40
  else if (missingEnvDocs > 8) security -= 30
  else if (missingEnvDocs > 4) security -= 20
  if (!i.hasEnvExample) security -= 10

  let designSystem = 0
  const isUiProject = dsComponentFiles > 0
  if (isUiProject) {
    designSystem = 35
    if (i.dsTokens) designSystem += 35
    designSystem += Math.round(dsVariantRatio * 30)
    designSystem -= Math.min(25, dsHardcodedColors * 2)
  } else {
    // not a UI project — neutral baseline
    designSystem = 100
  }

  const architecture2 = clamp(architecture)
  const techDebt2 = clamp(techDebt)
  const performance2 = clamp(performance)
  const documentation2 = clamp(documentation)
  const security2 = clamp(security)
  const designSystem2 = clamp(designSystem)

  // Overall score: dynamically weighted so non-UI projects aren't penalized for lack of design system
  const overall = isUiProject
    ? clamp(
        architecture2 * 0.2 +
          techDebt2 * 0.15 +
          performance2 * 0.2 +
          documentation2 * 0.2 +
          security2 * 0.15 +
          designSystem2 * 0.1
      )
    : clamp(
        architecture2 * 0.25 +
          techDebt2 * 0.2 +
          performance2 * 0.2 +
          documentation2 * 0.2 +
          security2 * 0.15
      )

  return {
    architecture: architecture2,
    techDebt: techDebt2,
    performance: performance2,
    documentation: documentation2,
    security: security2,
    designSystem: designSystem2,
    overall,
  }
}
