'use client'

import dynamic from 'next/dynamic'
import { useMemo } from 'react'
import { ChevronRight } from 'lucide-react'
import { Disclosure, Section } from '@/components/ui/section'
import { Skeleton } from '@/components/ui/skeleton'
import { buildModuleGraph, collectFileLineCounts, type StructureLineNode } from '@/components/dashboard/architecture/module-graph'
import { HotspotList } from '@/components/dashboard/hotspot-list'
import type { AnalysisRow, TechStack } from '@/components/dashboard/project-report'
import type { HotspotEntry } from '@/server/analysis/types'

// React Flow is the heaviest dependency here and only this tab needs it.
const GraphCanvas = dynamic(() => import('@/components/dashboard/architecture/graph-canvas'), {
  ssr: false,
  loading: () => <Skeleton className="h-[480px] w-full" />,
})

const VISIBLE_CYCLES = 5

interface DesignSystem {
  componentFiles: number
  tokenType: string | null
  hardcodedColors: number
  variantComponents: number
}

function CycleList({ cycles }: { cycles: string[][] }) {
  return (
    <ul className="divide-y divide-border/70">
      {cycles.map((cycle, index) => (
        <li key={index} className="break-all py-2 font-mono text-xs text-muted-foreground">
          {cycle.join(' imports ')}
        </li>
      ))}
    </ul>
  )
}

export function CodeStructure({ report, stack }: { report: AnalysisRow; stack: TechStack | null }) {
  const metrics = report.metrics
  const structure = report.structure as
    | { tree?: StructureLineNode[]; topLevelDirs?: string[]; avgFileLines?: number }
    | null
  const designSystem = report.designSystem as DesignSystem | null | undefined
  const cycles = useMemo(() => (metrics?.circularDeps as string[][] | undefined) ?? [], [metrics])
  const hotspots = Array.isArray(metrics?.hotspots) ? (metrics.hotspots as HotspotEntry[]) : []
  const tree = structure?.tree
  const graph = useMemo(() => {
    const source = report.dependencyGraph
    if (!source || !Array.isArray(source.nodes)) return null
    return buildModuleGraph({ nodes: source.nodes, edges: source.edges ?? [] }, cycles, collectFileLineCounts(tree ?? []))
  }, [report.dependencyGraph, cycles, tree])

  const count = (key: string) => (metrics?.[key] as number | undefined) ?? 0
  const stackItems = [
    stack?.framework,
    stack?.packageManager,
    ...(stack?.languages ?? []),
    ...(stack?.databases ?? []),
    ...(stack?.testing ?? []),
    ...(stack?.ui ?? []),
  ].filter(Boolean)

  const measurements: [string, [string, string | number][]][] = [
    [
      'Size',
      [
        ['Source files', count('files')],
        ['Lines of code', count('loc').toLocaleString('en-US')],
        ['Average lines per file', structure?.avgFileLines ?? '—'],
        ['Top-level folders', structure?.topLevelDirs?.length ?? 0],
      ],
    ],
    [
      'Components',
      [
        ['Total', count('components')],
        ['Server', count('serverComponents')],
        ['Client', count('clientComponents')],
        ['Custom hooks', count('hooks')],
      ],
    ],
    [
      'Cleanup',
      [
        ['Uses of any', count('anyTypes')],
        ['console.log calls', count('consoleLogs')],
        ['TODO comments', count('todos')],
        ['Unused exports', Array.isArray(metrics?.deadExports) ? metrics.deadExports.length : 0],
      ],
    ],
    [
      'Design system',
      [
        ['Component files', designSystem?.componentFiles ?? 0],
        ['Design tokens', designSystem?.tokenType ?? 'None'],
        ['Hardcoded colors', designSystem?.hardcodedColors ?? 0],
        [
          'Components with variants',
          designSystem && designSystem.componentFiles > 0
            ? `${Math.round((designSystem.variantComponents / designSystem.componentFiles) * 100)}%`
            : '—',
        ],
      ],
    ],
  ]

  return (
    <div className="space-y-10">
      <Section
        title="Module map"
        description={
          graph
            ? 'Each box is a folder. An arrow points to the folder being imported.'
            : undefined
        }
      >
        {graph ? (
          <GraphCanvas graph={graph} />
        ) : (
          <p className="text-sm text-muted-foreground">This scan has no import data. Re-analyze the project to build the map.</p>
        )}
      </Section>

      {cycles.length > 0 && (
        <Section
          title={`Import cycles (${cycles.length})`}
          description="These files import each other in a loop, so none of them can change or load alone."
        >
          <CycleList cycles={cycles.slice(0, VISIBLE_CYCLES)} />
          {cycles.length > VISIBLE_CYCLES && (
            <details>
              <summary className="cursor-pointer text-sm text-primary hover:underline">
                Show {cycles.length - VISIBLE_CYCLES} more
              </summary>
              <CycleList cycles={cycles.slice(VISIBLE_CYCLES)} />
            </details>
          )}
        </Section>
      )}

      {hotspots.length > 0 && (
        <Section
          title="Hotspots"
          description="Complex files that change often, from up to 100 recent commits. Bugs tend to gather here, so refactor these first."
        >
          <HotspotList hotspots={hotspots} />
        </Section>
      )}

      <div className="border-b border-border">
        {stackItems.length > 0 && (
          <Disclosure title="Tech stack" summary={stackItems.slice(0, 4).join(', ')}>
            <p className="text-sm text-muted-foreground">{stackItems.join(', ')}</p>
          </Disclosure>
        )}
        <Disclosure title="Measurements" summary={`${count('files')} files, ${count('loc').toLocaleString('en-US')} lines`}>
          <div className="grid gap-x-12 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {measurements.map(([title, rows]) => (
              <div key={title}>
                <h3 className="text-sm font-medium text-foreground">{title}</h3>
                <dl className="mt-1 divide-y divide-border/60 text-sm">
                  {rows.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-1.5">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="tabular-nums text-foreground">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </Disclosure>
        {tree && tree.length > 0 && (
          <Disclosure title="File tree" summary={structure?.topLevelDirs?.slice(0, 6).join(', ')}>
            <StructureTree nodes={tree} />
          </Disclosure>
        )}
      </div>
    </div>
  )
}

function StructureTree({ nodes }: { nodes: StructureLineNode[] }) {
  return (
    <ul className="max-w-2xl font-mono text-xs">
      {nodes.map((node) =>
        node.type === 'dir' ? (
          <li key={node.name}>
            <details className="group/dir">
              <summary className="flex cursor-pointer list-none items-center gap-1 py-1 text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  className="size-3.5 text-muted-foreground transition-transform group-open/dir:rotate-90 motion-reduce:transition-none"
                  aria-hidden="true"
                />
                {node.name}/
              </summary>
              <div className="ml-1.5 border-l border-border pl-3">
                <StructureTree nodes={node.children ?? []} />
              </div>
            </details>
          </li>
        ) : (
          <li key={node.name} className="flex justify-between gap-4 py-1 pl-[18px] text-muted-foreground">
            <span className="min-w-0 truncate">{node.name}</span>
            {node.lines != null && <span className="shrink-0 tabular-nums">{node.lines} lines</span>}
          </li>
        )
      )}
    </ul>
  )
}
