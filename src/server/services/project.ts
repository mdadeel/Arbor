import { prisma } from '@/lib/prisma'
import { filterStoredFindings } from '@/lib/finding-suppression'

/** Pull request scans never represent the project itself. */
const BRANCH_SCAN = { pullRequestNumber: null } as const

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'project'
}

async function uniqueSlug(userId: string, base: string): Promise<string> {
  const existing = await prisma.project.findMany({
    where: { userId, slug: { startsWith: base } },
    select: { slug: true },
  })
  const taken = new Set(existing.map((project) => project.slug))
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

export type CreateProjectInput = {
  name: string
  description?: string
  repoFullName: string
  repoUrl: string
  defaultBranch: string
  repoPrivate: boolean
}

export async function createProject(userId: string, input: CreateProjectInput) {
  const slug = await uniqueSlug(userId, slugify(input.name))
  return prisma.project.create({
    data: {
      userId,
      slug,
      name: input.name,
      description: input.description,
      repoFullName: input.repoFullName,
      repoUrl: input.repoUrl,
      defaultBranch: input.defaultBranch,
      repoPrivate: input.repoPrivate,
    },
  })
}

export async function listProjects(userId: string) {
  return prisma.project.findMany({
    where: { userId, status: 'active' },
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: { select: { analyses: { where: BRANCH_SCAN } } },
      // Only scalar columns are selected; the findings JSON is never loaded here.
      analyses: {
        where: BRANCH_SCAN,
        take: 6,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          createdAt: true,
          overallScore: true,
          findingsCount: true,
          criticalFindingsCount: true,
          analysisVersion: true,
        },
      },
    },
  })
}

export async function getProjectBySlug(userId: string, slug: string) {
  const project = await prisma.project.findFirst({
    where: { userId, slug },
    select: {
      id: true,
      slug: true,
      name: true,
      repoFullName: true,
      defaultBranch: true,
      repoPrivate: true,
      repoUrl: true,
      description: true,
      latestScores: true,
      detectedStack: true,
      lastAnalyzedAt: true,
      scanEnabled: true,
      scanCadence: true,
      nextScanAt: true,
      lastScheduledScanAt: true,
      prChecksEnabled: true,
      status: true,
      _count: { select: { analyses: { where: BRANCH_SCAN } } },
    },
  })
  if (!project) return null

  const [analyses, latestCompletedAnalysis, suppressions] = await Promise.all([
    prisma.analysis.findMany({
      where: { projectId: project.id, ...BRANCH_SCAN },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        status: true,
        branch: true,
        commitSha: true,
        overallScore: true,
        durationMs: true,
        errorMessage: true,
        createdAt: true,
        startedAt: true,
        completedAt: true,
      },
    }),
    prisma.analysis.findFirst({
      where: { projectId: project.id, status: 'completed', ...BRANCH_SCAN },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        branch: true,
        commitSha: true,
        overallScore: true,
        architectureScore: true,
        techDebtScore: true,
        performanceScore: true,
        documentationScore: true,
        securityScore: true,
        designSystemScore: true,
        techStack: true,
        structure: true,
        findings: true,
        metrics: true,
        dependencyGraph: true,
        designSystem: true,
        durationMs: true,
        errorMessage: true,
        shareTokenHash: true,
        createdAt: true,
        startedAt: true,
        completedAt: true,
      },
    }),
    prisma.findingSuppression.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, ruleId: true, file: true, reason: true, createdAt: true },
    }),
  ])

  const visibleLatest = latestCompletedAnalysis
    ? (() => {
        const { shareTokenHash, ...analysis } = latestCompletedAnalysis
        return {
          ...analysis,
          findings: filterStoredFindings(analysis.findings, suppressions),
          shareEnabled: Boolean(shareTokenHash),
        }
      })()
    : null

  return {
    ...project,
    analyses,
    latestCompletedAnalysis: visibleLatest,
    suppressions,
    analysesCount: project._count.analyses,
  }
}
