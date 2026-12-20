'use client'

import { Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { AiActionPlan } from '@/lib/ai-schemas'

interface ActionPlanCardProps {
  configured: boolean
  plan: AiActionPlan | null
  pending: boolean
  error: string | null
  onGenerate: () => void
}

export function ActionPlanCard({ configured, plan, pending, error, onGenerate }: ActionPlanCardProps) {
  if (!configured) return null

  return (
    <Card className="border-border">
      <CardHeader className="py-3 px-4 border-b border-border/80 flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            AI action plan
          </CardTitle>
          <CardDescription className="text-xs mt-0.5">
            Optional BYOK advisor. Sends report scores and finding metadata only, never source code, and never changes
            scores, findings, or exports.
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onGenerate}
          disabled={pending}
          className="h-7 text-xs gap-1.5 cursor-pointer shrink-0"
        >
          {pending ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-3 w-3" aria-hidden="true" />
          )}
          {pending ? 'Generating…' : plan ? 'Regenerate plan' : 'Generate AI action plan'}
        </Button>
      </CardHeader>
      <CardContent className="p-4 space-y-4 text-xs">
        {error && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
        {!plan && !error && (
          <p className="text-muted-foreground">
            Generate a prioritized plan from the deterministic report. Existing guidance and findings stay as they are.
          </p>
        )}
        {plan && (
          <>
            <p className="leading-relaxed text-foreground">{plan.summary}</p>
            {plan.priorities.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Priorities</h4>
                <ol className="space-y-2">
                  {plan.priorities.map((priority, index) => (
                    <li key={`${priority.title}-${index}`} className="rounded-lg border border-border/70 bg-background/40 p-3 space-y-1">
                      <p className="font-semibold text-foreground">
                        <span className="mr-1 font-mono">{index + 1}.</span>
                        <span>{priority.title}</span>
                      </p>
                      <p className="text-muted-foreground">{priority.why}</p>
                      <p className="text-[11px] text-label-secondary">
                        <span className="font-medium text-label-primary">First step:</span> {priority.firstStep}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {plan.quickWins.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Quick wins</h4>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted-foreground">
                    {plan.quickWins.map((item, index) => (
                      <li key={`${item}-${index}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {plan.refactorIdeas.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Refactor ideas</h4>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted-foreground">
                    {plan.refactorIdeas.map((item, index) => (
                      <li key={`${item}-${index}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
