import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { Prisma } from '@prisma/client'
import { router, protectedProcedure } from '@/server/trpc'
import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import { normalizeGitHubRepoUrl } from '@/lib/github-repo'
import { SCAN_CADENCES, nextScanRun } from '@/lib/workflow'
import { setPullRequestChecks } from '@/server/services/pull-request-checks'
import { kickAnalysisQueue } from '@/server/services/analysis-queue'
import { fetchRepositoryPrivacy } from '@/server/services/clone'
import { resolveGitHubToken } from '@/server/services/github'
import { getSecurityOverview } from '@/server/services/security-overview'
import { consumeAnalysisQuota } from '@/server/services/quotas'
import {
  createProject,
  getProjectBySlug,
  listProjects,
  slugify,
} from '@/server/services/project'
import { requireAccessibleProject } from '@/server/services/project-access'
import {
  listSuppressions,
  suppressFinding,
  unsuppressFinding,
} from '@/server/services/suppressions'
import { filterStoredFindings } from '@/lib/finding-suppression'
import { compareCompletedAnalyses } from '@/server/services/analysis-diff'
import { createShareLink, revokeShareLink } from '@/server/services/share-links'

const RUNNING_STATUSES = ['queued', 'cloning', 'analyzing'] as const

const repoInput = {
  name: z.string().min(1).max(80),
  description: z.string().max(500).optional(),
  repoFullName: z.string().min(3).max(200),
  repoUrl: z.string().url(),
  defaultBranch: z.string().min(1).max(100),
  /**
   * Accepted for backwards compatibility and ignored: visibility gates the public
   * badge, so the server reads it from GitHub instead of trusting the client.
   */
  repoPrivate: z.boolean().optional(),
}

/** GitHub's visibility for the repository; unknown is treated as private (fail closed). */
async function detectRepositoryPrivacy(userId: string, repoFullName: string): Promise<boolean> {
  let token: string | null = null
  try {
    token = (await resolveGitHubToken(userId)).token
  } catch {
    // No usable token: a public repository is still readable anonymously.
  }
  return (await fetchRepositoryPrivacy(repoFullName, token ?? undefined)) ?? true
}

export const projectRouter = router({
  create: protectedProcedure.input(z.object(repoInput)).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id
    const repoFullName = input.repoFullName.trim()
    const existing = await prisma.project.findUnique({
      where: { userId_repoFullName: { userId, repoFullName } },
      select: { id: true, status: true },
    })
    if (existing?.status === 'archived') {
      throw new TRPCError({
        code: 'CONFLICT',
        message: 'This repository is archived. Restore it from the Projects page to keep its history.',
      })
    }
    if (existing) {
      throw new TRPCError({
        code: 'CONFLICT',
        message: 'This repository has already been added.',
      })
    }
    let repoUrl: string
    try {
      repoUrl = normalizeGitHubRepoUrl(input.repoUrl, repoFullName)
    } catch (error) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: error instanceof Error ? error.message : 'Invalid GitHub repository URL.',
      })
    }

    // The automatic first analysis consumes the same hourly budget as a manual
    // scan, checked up-front so a refused request never leaves a half-initialized project.
    await consumeAnalysisQuota(userId)

    const repoPrivate = await detectRepositoryPrivacy(userId, repoFullName)
    const project = await createProject(userId, { ...input, repoFullName, repoUrl, repoPrivate })
    await prisma.analysis.create({
      data: { projectId: project.id, branch: input.defaultBranch, status: 'queued' },
    })
    kickAnalysisQueue()
    return project
  }),

  list: protectedProcedure.query(({ ctx }) => listProjects(ctx.session.user.id)),

  recentAnalyses: protectedProcedure.query(async ({ ctx }) => {
    return prisma.analysis.findMany({
      where: { project: { userId: ctx.session.user.id } },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: {
        id: true,
        status: true,
        createdAt: true,
        durationMs: true,
        commitSha: true,
        overallScore: true,
        pullRequestNumber: true,
        project: { select: { name: true, slug: true, repoFullName: true } },
      },
    })
  }),

  securityOverview: protectedProcedure.query(({ ctx }) => getSecurityOverview(ctx.session.user.id)),

  /** Small enough to poll: the full report is only refetched when the status changes. */
  scanStatus: protectedProcedure.input(z.object({ slug: z.string() })).query(async ({ ctx, input }) => {
    const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
    const scan = await prisma.analysis.findFirst({
      where: { projectId: project.id, pullRequestNumber: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, startedAt: true, commitSha: true, metrics: true },
    })
    if (!scan) return null
    const { metrics, ...status } = scan
    const progress = (metrics as { progress?: { step?: string } } | null)?.progress
    return { ...status, metrics: progress ? { progress } : null }
  }),

  bySlug: protectedProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectBySlug(ctx.session.user.id, slugify(input.slug))
      if (!project) throw new TRPCError({ code: 'NOT_FOUND' })
      return { ...project, prChecksAvailable: Boolean(env.GITHUB_WEBHOOK_SECRET) }
    }),

  setSchedule: protectedProcedure
    .input(
      z.object({
        slug: z.string(),
        enabled: z.boolean(),
        cadence: z.enum(SCAN_CADENCES),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      return prisma.project.update({
        where: { id: project.id },
        data: {
          scanEnabled: input.enabled,
          scanCadence: input.cadence,
          nextScanAt: input.enabled ? nextScanRun(new Date(), input.cadence) : null,
        },
        select: { scanEnabled: true, scanCadence: true, nextScanAt: true },
      })
    }),

  setPrChecks: protectedProcedure
    .input(z.object({ slug: z.string(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      await setPullRequestChecks(ctx.session.user.id, project, input.enabled)
    }),

  update: protectedProcedure
    .input(
      z.object({
        slug: z.string(),
        name: z.string().min(1).max(80).optional(),
        description: z.string().max(500).nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { slug, ...data } = input
      const project = await requireAccessibleProject(ctx.session.user.id, slug)
      return prisma.project.update({ where: { id: project.id }, data })
    }),

  archive: protectedProcedure
    .input(z.object({ slug: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      return prisma.project.update({
        where: { id: project.id },
        data: { status: 'archived', scanEnabled: false, nextScanAt: null },
      })
    }),

  archived: protectedProcedure.query(({ ctx }) =>
    prisma.project.findMany({
      where: { userId: ctx.session.user.id, status: 'archived' },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, slug: true, name: true, repoFullName: true },
    })
  ),

  restore: protectedProcedure.input(z.object({ slug: z.string() })).mutation(async ({ ctx, input }) => {
    const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
    return prisma.project.update({ where: { id: project.id }, data: { status: 'active' }, select: { slug: true } })
  }),

  /** Permanent: cascades to every report, suppression, and share link. */
  remove: protectedProcedure
    .input(z.object({ slug: z.string(), confirmRepo: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      if (input.confirmRepo !== project.repoFullName) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'The repository name does not match.' })
      }
      await prisma.project.delete({ where: { id: project.id } })
    }),

  analyze: protectedProcedure
    .input(z.object({ slug: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const project = await requireAccessibleProject(userId, input.slug)

      if (project.status === 'archived') {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Restore this project before scanning it again.' })
      }

      const existingRunning = await prisma.analysis.findFirst({
        where: { projectId: project.id, pullRequestNumber: null, status: { in: [...RUNNING_STATUSES] } },
        select: { id: true },
      })
      if (existingRunning) {
        throw new TRPCError({ code: 'CONFLICT', message: 'An analysis is already queued or running for this project.' })
      }

      await consumeAnalysisQuota(userId)

      try {
        const analysis = await prisma.$transaction(async (tx) => {
          const runningInTx = await tx.analysis.findFirst({
            where: { projectId: project.id, pullRequestNumber: null, status: { in: [...RUNNING_STATUSES] } },
            select: { id: true },
          })
          if (runningInTx) {
            throw new TRPCError({ code: 'CONFLICT', message: 'An analysis is already queued or running for this project.' })
          }
          return tx.analysis.create({
            data: { projectId: project.id, branch: project.defaultBranch, status: 'queued' },
          })
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
        kickAnalysisQueue()
        return analysis
      } catch (error) {
        if (error instanceof TRPCError) throw error
        if ((error as { code?: string })?.code === 'P2034') {
          throw new TRPCError({ code: 'CONFLICT', message: 'Another analysis was queued at the same time.' })
        }
        throw error
      }
    }),

  suppressions: protectedProcedure
    .input(z.object({ slug: z.string() }))
    .query(({ ctx, input }) => listSuppressions(ctx.session.user.id, input.slug)),

  suppressFinding: protectedProcedure
    .input(
      z.object({
        slug: z.string(),
        ruleId: z.string().min(1).max(160),
        file: z.string().min(1).max(500).optional(),
        reason: z.string().max(300).optional(),
      })
    )
    .mutation(({ ctx, input }) => {
      const { slug, ...data } = input
      return suppressFinding(ctx.session.user.id, slug, data)
    }),

  unsuppressFinding: protectedProcedure
    .input(z.object({ slug: z.string(), id: z.string().min(1) }))
    .mutation(({ ctx, input }) => unsuppressFinding(ctx.session.user.id, input.slug, input.id)),

  compare: protectedProcedure
    .input(z.object({ slug: z.string(), analysisId: z.string() }))
    .query(({ ctx, input }) =>
      compareCompletedAnalyses(ctx.session.user.id, input.slug, input.analysisId)
    ),

  createShareLink: protectedProcedure
    .input(z.object({ slug: z.string(), analysisId: z.string().min(1) }))
    .mutation(({ ctx, input }) =>
      createShareLink(ctx.session.user.id, input.slug, input.analysisId)
    ),

  revokeShareLink: protectedProcedure
    .input(z.object({ slug: z.string(), analysisId: z.string().min(1) }))
    .mutation(({ ctx, input }) =>
      revokeShareLink(ctx.session.user.id, input.slug, input.analysisId)
    ),

  analysisReport: protectedProcedure
    .input(z.object({ slug: z.string(), analysisId: z.string() }))
    .query(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      const analysis = await prisma.analysis.findFirst({
        where: { id: input.analysisId, projectId: project.id, status: 'completed' },
        select: {
          id: true,
          status: true,
          branch: true,
          pullRequestNumber: true,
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
          completedAt: true,
        },
      })
      if (!analysis) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Historical report not found or analysis did not complete.' })
      }
      const suppressions = await prisma.findingSuppression.findMany({
        where: { projectId: project.id },
        select: { ruleId: true, file: true },
      })
      const { shareTokenHash, ...report } = analysis
      return {
        ...report,
        findings: filterStoredFindings(analysis.findings, suppressions),
        shareEnabled: Boolean(shareTokenHash),
      }
    }),
})
