import type { HotspotEntry } from '@/server/analysis/types'

const VISIBLE = 5

function HotspotRows({ hotspots, max }: { hotspots: readonly HotspotEntry[]; max: number }) {
  return (
    <ol className="divide-y divide-border/70">
      {hotspots.map((hotspot) => (
        <li key={hotspot.file} className="grid grid-cols-[1fr_6rem] items-center gap-x-6 gap-y-1 py-2.5 text-sm md:grid-cols-[1fr_20rem_8rem]">
          <span className="min-w-0 truncate font-mono text-xs text-foreground" title={hotspot.file}>
            {hotspot.file}
          </span>
          <span className="order-3 col-span-2 text-xs tabular-nums text-muted-foreground md:order-none md:col-span-1">
            {hotspot.churn} commits, complexity {hotspot.cyclomaticComplexity}, {hotspot.loc.toLocaleString('en-US')} lines
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-muted" title={`Score ${hotspot.score}`}>
            <span className="block h-full rounded-full bg-foreground/60" style={{ width: `${(hotspot.score / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Files ranked by how often they change times how complex they are. */
export function HotspotList({ hotspots }: { hotspots: readonly HotspotEntry[] | null | undefined }) {
  if (!hotspots || hotspots.length === 0) return null
  const max = Math.max(1, ...hotspots.map((hotspot) => hotspot.score))
  const rest = hotspots.slice(VISIBLE)
  return (
    <div>
      <HotspotRows hotspots={hotspots.slice(0, VISIBLE)} max={max} />
      {rest.length > 0 && (
        <details className="border-t border-border/70">
          <summary className="cursor-pointer py-2.5 text-sm text-primary hover:underline">Show {rest.length} more</summary>
          <HotspotRows hotspots={rest} max={max} />
        </details>
      )}
    </div>
  )
}
