import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { router, protectedProcedure } from '@/server/trpc'
import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import type { Finding } from '@/server/analysis/types'
import { requireAccessibleProject } from '@/server/services/project-access'
import {
  createIssue,
  getMaintainOverview,
  isRepositoryPrivate,
  mergePullRequest,
  rerunFailedJobs,
  updatePullRequestBranch,
} from '@/server/services/github-maintain'

const slug = z.string().min(1)
const pullRequest = z.object({
  slug,
  number: z.number().int().positive(),
  headSha: z.string().regex(/^[0-9a-f]{40}$/i),
})

function issueBody(finding: Finding, reportUrl: string): string {
  const location = finding.file ? `\`${finding.file}${finding.line ? `:${finding.line}` : ''}\`` : 'Repository-wide'
  return [
    finding.detail,
    '',
    `**Location:** ${location}`,
    `**Rule:** \`${finding.ruleId ?? finding.id}\` (${finding.severity})`,
    finding.impact ? `**Impact:** ${finding.impact}` : null,
    finding.recommendation ? `**Suggested fix:** ${finding.recommendation}` : null,
    '',
    `Found by [Arbor](${reportUrl}).`,
  ]
    .filter((line) => line !== null)
    .join('\n')
}

export const maintainRouter = router({
  overview: protectedProcedure.input(z.object({ slug })).query(async ({ ctx, input }) => {
    const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
    return getMaintainOverview(ctx.session.user.id, project)
  }),

  merge: protectedProcedure
    .input(pullRequest.extend({ method: z.enum(['squash', 'merge', 'rebase']) }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      return mergePullRequest(ctx.session.user.id, project, input)
    }),

  updateBranch: protectedProcedure.input(pullRequest).mutation(async ({ ctx, input }) => {
    const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
    await updatePullRequestBranch(ctx.session.user.id, project, input)
  }),

  rerunFailed: protectedProcedure
    .input(z.object({ slug, runId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireAccessibleProject(ctx.session.user.id, input.slug)
      await rerunFailedJobs(ctx.session.user.id, project, input.runId)
    }),

  createIssue: protectedProcedure
    .input(z.object({ slug, analysisId: z.string().min(1), findingId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const project = await requireAccessibleProject(userId, input.slug)
      const analysis = await prisma.analysis.findFirst({
        where: { id: input.analysisId, projectId: project.id, status: 'completed' },
        select: { findings: true },
      })
      const findings = (Array.isArray(analysis?.findings) ? analysis.findings : []) as unknown as Finding[]
      const finding = findings.find((item) => item.id === input.findingId)
      if (!finding) throw new TRPCError({ code: 'NOT_FOUND', message: 'Finding not found in this report.' })

      // A public issue would tell attackers where the leak or vulnerability is.
      if (finding.category === 'security' && !(await isRepositoryPrivate(userId, project))) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'This repository is public, so an issue would disclose a security problem. Fix it first, or use a private security advisory on GitHub.',
        })
      }
      const reportUrl = `${env.APP_URL.replace(/\/+$/, '')}/projects/${project.slug}?tab=findings`
      return createIssue(userId, project, { title: `[Arbor] ${finding.title}`, body: issueBody(finding, reportUrl) })
    }),
})
