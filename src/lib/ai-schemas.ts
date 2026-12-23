import { z } from 'zod'

const sentence = (max: number) => z.string().trim().min(1).max(max)

/** Strict output contract for a per-finding AI suggestion. */
export const findingSuggestionSchema = z
  .object({
    verdict: z.enum(['likely_issue', 'needs_review', 'likely_false_positive']),
    summary: sentence(1200),
    steps: z.array(sentence(600)).min(1).max(8),
    exampleFix: sentence(2000).optional(),
    caveats: z.array(sentence(400)).max(6),
  })
  .strict()

/** Strict output contract for a report-level AI action plan. */
export const aiActionPlanSchema = z
  .object({
    summary: sentence(1500),
    priorities: z
      .array(
        z
          .object({
            title: sentence(200),
            why: sentence(600),
            firstStep: sentence(600),
          })
          .strict()
      )
      .min(1)
      .max(8),
    refactorIdeas: z.array(sentence(600)).max(8),
    quickWins: z.array(sentence(400)).max(8),
  })
  .strict()

export type FindingSuggestion = z.infer<typeof findingSuggestionSchema>
export type AiActionPlan = z.infer<typeof aiActionPlanSchema>
