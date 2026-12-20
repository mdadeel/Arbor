import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { Prisma } from '@prisma/client'
import { router, protectedProcedure } from '@/server/trpc'
import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import { normalizeGitHubRepoUrl } from '@/lib/github-repo'
import { SCAN_CADENCES, nextScanRun } from '@/lib/workflow'
import { ensureRepositoryWebhook } from '@/server/services/pull-request-checks'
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
  repoPrivate: z.boolean(),
}

export const projectRouter = router({
  create: protectedProcedure.input(z.object(repoInput)).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id
    const repoFullName = input.repoFullName.trim()
    const existing = await prisma.project.findUnique({
      where: { userId_repoFullName: { userId, repoFullName } },
      select: { id: true },
    })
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

    const project = await createProject(userId, { ...input, repoFullName, repoUrl })
    await prisma.analysis.create({
      data: { projectId: project.id, branch: input.defaultBranch, status: 'queued' },
    })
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
        project: { select: { name: true, slug: true, repoFullName: true } },
      },
    })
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

  enablePrChecks: protectedProcedure
    .input(z.object({ slug: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      return ensureRepositoryWebhook(ctx.session.user.id, project.repoFullName)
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
        data: { status: 'archived' },
      })
    }),

  analyze: protectedProcedure
    .input(z.object({ slug: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const project = await requireAccessibleProject(userId, input.slug)

      const existingRunning = await prisma.analysis.findFirst({
        where: { projectId: project.id, status: { in: [...RUNNING_STATUSES] } },
        select: { id: true },
      })
      if (existingRunning) {
        throw new TRPCError({ code: 'CONFLICT', message: 'An analysis is already queued or running for this project.' })
      }

      await consumeAnalysisQuota(userId)

      try {
        return await prisma.$transaction(async (tx) => {
          const runningInTx = await tx.analysis.findFirst({
            where: { projectId: project.id, status: { in: [...RUNNING_STATUSES] } },
            select: { id: true },
          })
          if (runningInTx) {
            throw new TRPCError({ code: 'CONFLICT', message: 'An analysis is already queued or running for this project.' })
          }
          return tx.analysis.create({
            data: { projectId: project.id, branch: project.defaultBranch, status: 'queued' },
          })
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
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
