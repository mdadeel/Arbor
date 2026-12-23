'use client'

import { useMemo, useState, type ReactNode } from 'react'
import ReactFlow, {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type NodeProps,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { Disclosure } from '@/components/ui/section'
import { layoutModules, NODE_WIDTH, type PositionedModule } from './auto-layout'
import type { ModuleGraph } from './module-graph'

type Selection =
  | { kind: 'node'; moduleId: string }
  | { kind: 'edge'; source: string; target: string }

const plural = (count: number, word: string) => `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`

const sizeText = (fileCount: number, lines: number) =>
  lines > 0 ? `${plural(fileCount, 'file')}, ${plural(lines, 'line')}` : plural(fileCount, 'file')

function ModuleNode({ data }: NodeProps<{ label: string; fileCount: number; lines: number; active: boolean }>) {
  return (
    <div
      className={`cursor-pointer rounded-md border bg-card px-3 py-2 text-sm transition-colors hover:border-foreground/60 ${
        data.active ? 'border-primary ring-1 ring-primary' : 'border-border-strong'
      }`}
      style={{ width: NODE_WIDTH }}
    >
      <Handle type="target" position={Position.Left} className="!border-0 !bg-transparent" />
      <span className="block truncate font-medium">{data.label}</span>
      <span className="block truncate text-xs text-muted-foreground">{sizeText(data.fileCount, data.lines)}</span>
      <Handle type="source" position={Position.Right} className="!border-0 !bg-transparent" />
    </div>
  )
}

const nodeTypes = { module: ModuleNode }

export default function GraphCanvas({ graph }: { graph: ModuleGraph }) {
  const [selection, setSelection] = useState<Selection | null>(null)
  const selectedModule = selection?.kind === 'node' ? selection.moduleId : null

  const { nodes, edges } = useMemo(() => {
    const positioned = layoutModules(graph.modules, graph.edges)
    const ns: FlowNode[] = positioned.map((m: PositionedModule) => ({
      id: m.id,
      type: 'module',
      position: m.position,
      data: { label: m.label, fileCount: m.fileCount, lines: m.lines, active: m.id === selectedModule },
    }))
    const es: FlowEdge[] = graph.edges.map((e) => {
      const linked = selectedModule === e.source || selectedModule === e.target
      const stroke = e.circular ? 'hsl(var(--amber-500))' : linked ? 'hsl(var(--primary))' : 'hsl(var(--border-strong))'
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        style: { stroke, strokeWidth: linked || e.circular ? 2 : 1, opacity: selectedModule && !linked ? 0.35 : 1 },
      }
    })
    return { nodes: ns, edges: es }
  }, [graph, selectedModule])

  const hidden = selection?.kind === 'node' ? graph.modules.find((m) => m.id === selection.moduleId) : undefined
  const hiddenImports =
    selection?.kind === 'edge'
      ? graph.edges.find((e) => e.source === selection.source && e.target === selection.target)
      : undefined

  if (graph.edges.length === 0 || graph.modules.length < 2) {
    return (
      <div className="space-y-3 text-sm">
        <ModuleList modules={graph.modules} />
        <p className="text-muted-foreground">There are no cross-module imports to draw.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="h-[480px] rounded-lg border border-border">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          // Never shrinks labels below a readable size: a wide map opens cropped and pans instead.
          fitViewOptions={{ padding: 0.1, minZoom: 0.75, maxZoom: 1 }}
          minZoom={0.25}
          nodesConnectable={false}
          nodesDraggable={false}
          zoomOnScroll={false}
          preventScrolling={false}
          onlyRenderVisibleElements
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_, n) => setSelection({ kind: 'node', moduleId: n.id })}
          // Enter or Space on a focused module reaches us only as a selection change.
          onNodesChange={(changes) => {
            for (const change of changes) {
              if (change.type === 'select' && change.selected) setSelection({ kind: 'node', moduleId: change.id })
            }
          }}
          onEdgeClick={(_, e) => setSelection({ kind: 'edge', source: e.source, target: e.target })}
          onPaneClick={() => setSelection(null)}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="hsl(var(--border))" />
          <Controls
            showInteractive={false}
            className="overflow-hidden rounded-md border border-border !shadow-none [&>button]:!border-border [&>button]:!bg-card [&>button]:!fill-foreground"
          />
        </ReactFlow>
      </div>

      <div aria-live="polite" className="text-sm">
        {!hidden && !hiddenImports && (
          <p className="text-muted-foreground">
            Drag to move around. Select a box or a line for the files behind it.
          </p>
        )}
        {hidden && (
          <Detail title={hidden.label} summary={sizeText(hidden.fileCount, hidden.lines)} more={hidden.files.length - 20}>
            {hidden.files.slice(0, 20).map((f) => (
              <li key={f} className="flex justify-between gap-3">
                <span className="truncate" title={f}>{f}</span>
                {hidden.fileLines[f] != null && <span className="shrink-0 tabular-nums">{hidden.fileLines[f].toLocaleString('en-US')}</span>}
              </li>
            ))}
          </Detail>
        )}
        {hiddenImports && (
          <Detail
            title={`${hiddenImports.source} imports ${hiddenImports.target}`}
            summary={`${plural(hiddenImports.count, 'import')}${hiddenImports.circular ? ', part of a cycle' : ''}`}
            more={hiddenImports.imports.length - 15}
          >
            {hiddenImports.imports.slice(0, 15).map(([from, to]) => (
              <li key={`${from}-${to}`} className="truncate" title={`${from} imports ${to}`}>
                {from} imports {to}
              </li>
            ))}
          </Detail>
        )}
      </div>
      <Disclosure title="Modules as a list" summary={String(graph.modules.length)}>
        <ModuleList modules={[...graph.modules].sort((a, b) => b.lines - a.lines)} />
      </Disclosure>
    </div>
  )
}

function ModuleList({ modules }: { modules: ModuleGraph['modules'] }) {
  return (
    <ul className="divide-y divide-border/70 text-sm">
      {modules.map((m) => (
        <li key={m.id} className="flex justify-between gap-4 py-2">
          <span className="font-medium">{m.label}</span>
          <span className="text-right text-muted-foreground">{sizeText(m.fileCount, m.lines)}</span>
        </li>
      ))}
    </ul>
  )
}

function Detail({ title, summary, more, children }: { title: string; summary: string; more: number; children: ReactNode }) {
  return (
    <>
      <p>
        <span className="font-medium">{title}</span> <span className="text-muted-foreground">{summary}</span>
      </p>
      <ul className="mt-2 grid gap-x-8 gap-y-1 font-mono text-xs text-muted-foreground md:grid-cols-2">
        {children}
        {more > 0 && <li>and {more} more</li>}
      </ul>
    </>
  )
}
