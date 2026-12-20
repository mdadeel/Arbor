import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { HotspotEntry } from '@/server/analysis/types'

const TIER_STYLES: Record<HotspotEntry['tier'], string> = {
  high: 'border-red-500/30 bg-red-500/10 text-red-400',
  medium: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  low: 'border-border bg-muted/40 text-muted-foreground',
}

export function HotspotCard({ hotspots }: { hotspots: readonly HotspotEntry[] | null | undefined }) {
  if (!hotspots || hotspots.length === 0) return null

  return (
    <Card className="border-border">
      <CardHeader className="py-3 px-4 border-b border-border/80">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Churn × complexity hotspots
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 space-y-3 text-xs">
        <ol className="divide-y divide-border/50">
          {hotspots.map((hotspot) => (
            <li
              key={hotspot.file}
              className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
            >
              <span
                className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground"
                title={hotspot.file}
              >
                {hotspot.file}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {hotspot.churn} commits × complexity {hotspot.cyclomaticComplexity} · {hotspot.loc} LOC · score{' '}
                {hotspot.score}
              </span>
              <span
                className={cn(
                  'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                  TIER_STYLES[hotspot.tier] ?? TIER_STYLES.low
                )}
              >
                {hotspot.tier}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Based on up to 100 recent commits from the temporary clone; churn × AST cyclomatic complexity highlights files
          that change often and are costly to modify. Use it to prioritize tests and refactoring, not as a defect verdict.
        </p>
      </CardContent>
    </Card>
  )
}
