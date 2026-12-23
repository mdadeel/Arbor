export type FindingCategory =
  | 'structure'
  | 'techDebt'
  | 'performance'
  | 'documentation'
  | 'security'
  | 'environment'
  | 'designSystem'
  | 'accessibility'
  | 'analysis'

/** A call that runs non-constant text, or a disabled TLS check. */
export interface UnsafeCall {
  rule: 'unsafe-eval' | 'unsafe-shell' | 'unsafe-sql' | 'tls-unverified'
  line: number
  /** Request data appears directly in the expression. */
  fromRequest: boolean
}

export type FindingSeverity = 'info' | 'warning' | 'critical'

export interface Finding {
  id: string
  category: FindingCategory
  severity: FindingSeverity
  title: string
  detail: string
  /** Why the static rule reported this finding. */
  explanation?: string
  /** Potential engineering or user impact if the signal is confirmed. */
  impact?: string
  /** A concrete, safe next step for the repository owner. */
  recommendation?: string
  /** Heuristic certainty; findings are not proof of a defect or exploit. */
  confidence?: 'high' | 'medium' | 'low'
  ruleId?: string
  evidence?: string[]
  file?: string
  line?: number
  count?: number
  paths?: string[]
}

export interface DetectedTechStack {
  languages: string[]
  framework: string | null
  packageManager: string | null
  databases: string[]
  testing: string[]
  ui: string[]
  keyDeps: string[]
  typescript: boolean
  monorepo: boolean
}

export interface StructureNode {
  name: string
  type: 'dir' | 'file'
  lines?: number
  children?: StructureNode[]
}

export interface ProjectStructure {
  fileCount: number
  loc: number
  avgFileLines: number
  dirs: { path: string; files: number }[]
  topLevelDirs: string[]
  entryPoints: string[]
  configFiles: string[]
  hugeFiles: { file: string; lines: number }[]
  tree: StructureNode[]
}

export interface ImportGraph {
  nodes: string[]
  edges: [string, string][]
}

export interface AnalysisCoverage {
  filesIncluded: number
  discoveredFilesAtLeast: number
  sourceFiles: number
  parsedFiles: number
  parseFailedFiles: number
  skippedLargeFiles: number
  unsupportedSourceFiles: number
  /** Source files in languages the engine cannot AST-parse (Go, Python, Rust, …). */
  foreignSourceFiles: number
  unreadableSourceFiles: number
  truncated: boolean
  partial: boolean
  repoBytes: number
  maxFiles: number
  maxFileSizeBytes: number
  maxParseFiles: number
}

export interface FileComplexityEntry {
  file: string
  loc: number
  cyclomaticComplexity: number
  functionCount: number
}

export interface HotspotEntry {
  file: string
  /** Commits touching the file in the analyzed history window. */
  churn: number
  linesChanged: number
  cyclomaticComplexity: number
  loc: number
  /** churn × cyclomaticComplexity. */
  score: number
  tier: 'high' | 'medium' | 'low'
}

export interface AnalysisMetrics {
  files: number
  loc: number
  coverage: AnalysisCoverage
  components: number
  hooks: number
  anyTypes: number
  consoleLogs: number
  todos: number
  reactFiles: number
  clientFiles: number
  serverComponents: number
  clientComponents: number
  unusedDeps: string[]
  deadExports: string[]
  circularDeps: string[][]
  imgTagCount: number
  nextImageCount: number
  jsdocCount: number
  commentRatio: number
  sourceEnvVars: string[]
  fileComplexities?: FileComplexityEntry[]
  hotspots?: HotspotEntry[]
}

export interface DesignSystemAudit {
  componentFiles: number
  components: number
  componentDirs: string[]
  // distinct source of design tokens (css vars, tailwind theme, etc.)
  tokenFiles: string[]
  tokenType: string | null
  // hardcoded color literals inside component files (#hex, rgb())
  hardcodedColors: number
  // share of component files that declare a variant prop (cva/shadcn-style)
  variantComponents: number
}

/** `null` means the dimension had no evidence to score, not that it scored zero. */
export type ScoreValue = number | null

export interface Scores {
  architecture: ScoreValue
  techDebt: ScoreValue
  performance: ScoreValue
  documentation: ScoreValue
  security: ScoreValue
  designSystem: ScoreValue
  overall: ScoreValue
}

export interface AnalysisReport {
  techStack: DetectedTechStack
  structure: ProjectStructure
  metrics: AnalysisMetrics
  importGraph: ImportGraph
  designSystem: DesignSystemAudit
  findings: Finding[]
  scores: Scores
}
