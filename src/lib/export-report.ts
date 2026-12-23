import type { FindingData } from '@/components/dashboard/finding-item'
import { buildRecommendedActions } from '@/lib/recommended-actions'

export interface ExportableProject {
  id: string
  slug: string
  name: string
  repoFullName: string
  defaultBranch: string
  repoUrl: string
  description?: string | null
}

export interface ExportableAnalysis {
  id: string
  status: string
  branch: string
  commitSha?: string | null
  overallScore?: number | null
  architectureScore?: number | null
  techDebtScore?: number | null
  performanceScore?: number | null
  documentationScore?: number | null
  securityScore?: number | null
  designSystemScore?: number | null
  techStack?: {
    framework?: string | null
    languages?: string[]
    packageManager?: string | null
    databases?: string[]
    testing?: string[]
    ui?: string[]
    keyDeps?: string[]
  } | null
  structure?: Record<string, unknown> | null
  findings?: FindingData[] | null
  metrics?: Record<string, unknown> | null
  durationMs?: number | null
  createdAt: string
}

/**
 * Generates an exhaustive, beautifully structured GitHub Flavored Markdown report.
 */
export function generateMarkdownReport(
  project: ExportableProject,
  analysis: ExportableAnalysis
): string {
  const dateStr = new Date(analysis.createdAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const durationSec = analysis.durationMs ? `${Math.round(analysis.durationMs / 1000)}s` : 'N/A'
  const sha = analysis.commitSha ? analysis.commitSha.slice(0, 7) : 'latest'

  const findings = analysis.findings ?? []
  const criticalFindings = findings.filter((f) => f.severity === 'critical')
  const criticalSecurity = criticalFindings.filter((f) => f.category === 'security').length
  const warningFindings = findings.filter((f) => f.severity === 'warning')
  const infoFindings = findings.filter((f) => f.severity === 'info')

  const metrics = analysis.metrics ?? {}
  const totalLoc = (metrics.totalLoc as number) ?? (metrics.linesOfCode as number) ?? (metrics.loc as number) ?? 'N/A'
  const totalFiles = (metrics.totalFiles as number) ?? (metrics.fileCount as number) ?? (metrics.files as number) ?? 'N/A'
  const circularDeps = (metrics.circularDeps as string[][]) ?? []
  const hotspots = Array.isArray(metrics.hotspots)
    ? (metrics.hotspots as Array<{
        file: string
        churn: number
        cyclomaticComplexity: number
        loc?: number
        score: number
        tier?: string
      }>)
    : []

  const stack = analysis.techStack

  const md: string[] = [
    `# Arbor Architecture Audit Report`,
    ``,
    `> **Project:** [${project.name}](${project.repoUrl}) (${project.repoFullName})  `,
    `> **Audited On:** ${dateStr} | **Duration:** ${durationSec} | **Branch:** \`${analysis.branch}\` | **Commit:** \`${sha}\``,
    ``,
    `---`,
    ``,
    `## Executive Summary`,
    ``,
    `| Metric | Score | Grade | Status |`,
    `|---|---|---|---|`,
    `| **Overall Score** | **${formatScore(analysis.overallScore)}** | ${getGrade(analysis.overallScore, criticalFindings.length)} | ${getStatus(analysis.overallScore, criticalFindings.length)} |`,
    `| Architecture | ${formatScore(analysis.architectureScore)} | ${getGrade(analysis.architectureScore)} | ${getStatus(analysis.architectureScore)} |`,
    `| Tech Debt | ${formatScore(analysis.techDebtScore)} | ${getGrade(analysis.techDebtScore)} | ${getStatus(analysis.techDebtScore)} |`,
    `| Performance | ${formatScore(analysis.performanceScore)} | ${getGrade(analysis.performanceScore)} | ${getStatus(analysis.performanceScore)} |`,
    `| Documentation | ${formatScore(analysis.documentationScore)} | ${getGrade(analysis.documentationScore)} | ${getStatus(analysis.documentationScore)} |`,
    `| Security | ${formatScore(analysis.securityScore)} | ${getGrade(analysis.securityScore, criticalSecurity)} | ${getStatus(analysis.securityScore, criticalSecurity)} |`,
    `| Design System | ${formatScore(analysis.designSystemScore)} | ${getGrade(analysis.designSystemScore)} | ${getStatus(analysis.designSystemScore)} |`,
    ``,
    `---`,
    ``,
    `## Recommended Actions`,
    ``,
    ...(findings.length === 0
      ? [`_No active findings require remediation._`, ``]
      : [
          `| # | Finding | Location | Blast Radius | Remediation | Effort |`,
          `|---|---|---|---|---|---|`,
          ...buildRecommendedActions(findings, { limit: 5 }).map(
            (action) =>
              `| ${action.rank} | **${action.title}** (${action.severity}) | \`${action.location}\` | ${action.blastRadiusLabel} | ${action.remediation} | **${action.effort}** |`
          ),
          ``,
        ]),
    `---`,
    ``,
    `## Codebase Metrics`,
    ``,
    `- **Total Lines of Code:** ${typeof totalLoc === 'number' ? totalLoc.toLocaleString() : totalLoc}`,
    `- **Analyzed Files:** ${typeof totalFiles === 'number' ? totalFiles.toLocaleString() : totalFiles}`,
    `- **Circular Dependencies:** ${circularDeps.length === 0 ? 'None detected (Clean)' : `${circularDeps.length} cycle(s) identified`}`,
    `- **Total Findings:** ${findings.length} (${criticalFindings.length} critical, ${warningFindings.length} warnings, ${infoFindings.length} suggestions)`,
    ``,
  ]

  if (stack) {
    md.push(
      `---`,
      ``,
      `## Detected Tech Stack`,
      ``,
      `- **Primary Framework:** ${stack.framework ?? 'Custom / Unspecified'}`,
      `- **Languages:** ${stack.languages?.join(', ') || 'N/A'}`,
      `- **Package Manager:** ${stack.packageManager ?? 'N/A'}`,
      `- **Databases & Stores:** ${stack.databases?.join(', ') || 'None detected'}`,
      `- **Testing Frameworks:** ${stack.testing?.join(', ') || 'None detected'}`,
      `- **UI & Styling:** ${stack.ui?.join(', ') || 'None detected'}`,
      ``
    )
  }

  if (circularDeps.length > 0) {
    md.push(
      `---`,
      ``,
      `## Circular Dependency Cycles`,
      ``,
      `Circular imports increase bundle size, cause initialization bugs, and complicate code reuse:`,
      ``
    )
    circularDeps.forEach((cycle, i) => {
      md.push(`${i + 1}. \`${cycle.join(' → ')}\``)
    })
    md.push(``)
  }

  if (hotspots.length > 0) {
    md.push(
      `---`,
      ``,
      `## Churn × Complexity Hotspots`,
      ``,
      `Files that change often and have high AST cyclomatic complexity (based on up to 100 recent commits):`,
      ``,
      `| File | Recent commits | Complexity | LOC | Score | Risk |`,
      `|---|---|---|---|---|---|`,
      ...hotspots.map(
        (hotspot) =>
          `| \`${hotspot.file}\` | ${hotspot.churn} | ${hotspot.cyclomaticComplexity} | ${hotspot.loc ?? 'N/A'} | ${hotspot.score} | ${hotspot.tier ?? 'N/A'} |`
      ),
      ``
    )
  }

  md.push(`---`, ``, `## Audit Findings & Action Items`, ``)

  if (findings.length === 0) {
    md.push(`*No findings in the files Arbor inspected.*`, ``)
  } else {
    if (criticalFindings.length > 0) {
      md.push(`### 🔴 Critical Issues (${criticalFindings.length})`, ``)
      md.push(`| Category | File : Line | Description |`)
      md.push(`|---|---|---|`)
      criticalFindings.forEach((f) => {
        const fileRef = f.file ? `\`${f.file}${f.line ? `:${f.line}` : ''}\`` : 'Global'
        const rule = f.title || f.category || 'Critical'
        const desc = f.detail.replace(/\|/g, '\\|')
        md.push(`| **${rule}** | ${fileRef} | ${desc} |`)
      })
      md.push(``)
    }

    if (warningFindings.length > 0) {
      md.push(`### 🟡 Warnings (${warningFindings.length})`, ``)
      md.push(`| Category | File : Line | Description |`)
      md.push(`|---|---|---|`)
      warningFindings.forEach((f) => {
        const fileRef = f.file ? `\`${f.file}${f.line ? `:${f.line}` : ''}\`` : 'Global'
        const rule = f.title || f.category || 'Warning'
        const desc = f.detail.replace(/\|/g, '\\|')
        md.push(`| **${rule}** | ${fileRef} | ${desc} |`)
      })
      md.push(``)
    }

    if (infoFindings.length > 0) {
      md.push(`### 🔵 Architectural Suggestions (${infoFindings.length})`, ``)
      md.push(`| Category | File : Line | Description |`)
      md.push(`|---|---|---|`)
      infoFindings.forEach((f) => {
        const fileRef = f.file ? `\`${f.file}${f.line ? `:${f.line}` : ''}\`` : 'Global'
        const rule = f.title || f.category || 'Notice'
        const desc = f.detail.replace(/\|/g, '\\|')
        md.push(`| **${rule}** | ${fileRef} | ${desc} |`)
      })
      md.push(``)
    }
  }

  md.push(
    `---`,
    ``,
    `*Generated automatically by [Arbor](https://arborgit.vercel.app) — AST Architectural Code Analysis.*`
  )

  return md.join('\n')
}

/**
 * Generates raw indented JSON representation of project & analysis.
 */
export function generateJsonReport(
  project: ExportableProject,
  analysis: ExportableAnalysis
): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      generator: 'Arbor AST Analysis Engine',
      version: '1.0.0',
      project: {
        id: project.id,
        slug: project.slug,
        name: project.name,
        repoFullName: project.repoFullName,
        repoUrl: project.repoUrl,
        defaultBranch: project.defaultBranch,
        description: project.description,
      },
      analysis,
    },
    null,
    2
  )
}

/**
 * Triggers a browser file download using Blob URL.
 */
export function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function formatScore(score?: number | null): string {
  return score == null ? 'N/A' : `${score}/100`
}

/** An open critical finding caps the grade at C, whatever the score. */
export function getGrade(score?: number | null, criticalCount = 0): string {
  if (score == null) return 'N/A'
  if (criticalCount > 0 && score >= 60) return 'C'
  if (score >= 90) return 'A+'
  if (score >= 80) return 'A'
  if (score >= 70) return 'B'
  if (score >= 60) return 'C'
  return 'D'
}

function getStatus(score?: number | null, criticalCount = 0): string {
  if (score == null) return 'Not Scored'
  if (criticalCount > 0) return `${criticalCount} critical open`
  if (score >= 80) return 'Healthy'
  if (score >= 60) return 'Warning'
  return 'Needs Attention'
}
