'use client'

import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import type { AiActionPlan } from '@/lib/ai-schemas'

interface ActionPlanProps {
  plan: AiActionPlan | null
  pending: boolean
  error: string | null
  onGenerate: () => void
}

function PlanList({ title, items }: { title: string; items: readonly string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <h3 className="font-medium text-foreground">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
        {items.map((item, index) => (
          <li key={`${item}-${index}`}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

export function ActionPlan({ plan, pending, error, onGenerate }: ActionPlanProps) {
  return (
    <div className="max-w-3xl space-y-4 text-sm leading-relaxed">
      <p className="text-muted-foreground">
        Sends scores and finding details to your AI provider, never source code. It does not change scores or findings.
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      {plan && (
        <>
          <p className="text-foreground">{plan.summary}</p>
          {plan.priorities.length > 0 && (
            <ol className="list-decimal space-y-3 pl-5">
              {plan.priorities.map((priority, index) => (
                <li key={`${priority.title}-${index}`}>
                  <p className="font-medium text-foreground">{priority.title}</p>
                  <p className="text-muted-foreground">{priority.why}</p>
                  <p className="text-muted-foreground">
                    <span className="text-foreground">Start with:</span> <span>{priority.firstStep}</span>
                  </p>
                </li>
              ))}
            </ol>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <PlanList title="Quick wins" items={plan.quickWins} />
            <PlanList title="Refactor ideas" items={plan.refactorIdeas} />
          </div>
        </>
      )}
      <Button variant="outline" size="sm" onClick={onGenerate} disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {pending ? 'Writing plan…' : plan ? 'Write a new plan' : 'Write action plan'}
      </Button>
    </div>
  )
}
