import { z } from 'zod'
import { router, protectedProcedure } from '@/server/trpc'
import {
  findingSuggestion,
  getAiSettings,
  reportPlan,
  saveAiSettings,
  testAiConnection,
} from '@/server/services/ai'

const providerSchema = z.enum(['openai', 'anthropic'])

export const aiRouter = router({
  settings: protectedProcedure.query(({ ctx }) => getAiSettings(ctx.session.user.id)),

  saveSettings: protectedProcedure
    .input(
      z.object({
        provider: providerSchema,
        model: z.string().min(1).max(80).optional(),
        apiKey: z.string().max(500).optional(),
      })
    )
    .mutation(({ ctx, input }) => saveAiSettings(ctx.session.user.id, input)),

  testConnection: protectedProcedure.mutation(({ ctx }) => testAiConnection(ctx.session.user.id)),

  findingSuggestion: protectedProcedure
    .input(
      z.object({
        slug: z.string(),
        analysisId: z.string().min(1),
        findingId: z.string().min(1),
      })
    )
    .mutation(({ ctx, input }) =>
      findingSuggestion(ctx.session.user.id, input.slug, {
        analysisId: input.analysisId,
        findingId: input.findingId,
      })
    ),

  reportPlan: protectedProcedure
    .input(z.object({ slug: z.string(), analysisId: z.string().min(1) }))
    .mutation(({ ctx, input }) =>
      reportPlan(ctx.session.user.id, input.slug, { analysisId: input.analysisId })
    ),
})
