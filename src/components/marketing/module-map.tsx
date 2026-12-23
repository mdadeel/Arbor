const NODES = [
  { id: 'app', x: 72, y: 200 },
  { id: 'components', x: 262, y: 70 },
  { id: 'orders', x: 262, y: 200 },
  { id: 'billing', x: 262, y: 330 },
  { id: 'lib', x: 480, y: 70 },
  { id: 'database', x: 480, y: 200 },
  { id: 'auth', x: 480, y: 330 },
]

const EDGES = [
  'M134 188 C170 180 160 80 200 74',
  'M134 200 L200 200',
  'M134 212 C170 220 160 320 200 326',
  'M324 70 L418 70',
  'M324 190 C372 180 368 88 418 80',
  'M324 200 L418 200',
  'M324 320 C372 310 368 222 418 212',
  'M324 330 L418 330',
]

const CYCLE = ['M240 224 C222 254 222 276 240 306', 'M284 306 C302 276 302 254 284 224']

/** Hand-placed example map. Edges draw in once; the import cycle draws last, in amber. */
export function ModuleMap() {
  return (
    <figure id="architecture" className="scroll-mt-24">
      <svg
        viewBox="0 0 552 400"
        className="h-auto w-full"
        role="img"
        aria-label="Example module map. App imports components, orders and billing. Orders and billing import each other."
      >
        <defs>
          <marker id="map-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L8 4 L0 8 Z" className="fill-label-quaternary" />
          </marker>
          <marker id="map-arrow-cycle" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 0 L8 4 L0 8 Z" className="fill-amber-500" />
          </marker>
        </defs>
        {EDGES.map((d, index) => (
          <path
            key={d}
            d={d}
            pathLength={1}
            fill="none"
            strokeWidth="1.5"
            markerEnd="url(#map-arrow)"
            className="edge-draw stroke-label-quaternary"
            style={{ animationDelay: `${200 + index * 70}ms` }}
          />
        ))}
        {CYCLE.map((d, index) => (
          <path
            key={d}
            d={d}
            pathLength={1}
            fill="none"
            strokeWidth="2.5"
            markerEnd="url(#map-arrow-cycle)"
            className="edge-draw stroke-amber-500"
            style={{ animationDelay: `${1100 + index * 250}ms` }}
          />
        ))}
        {NODES.map(({ id, x, y }) => {
          const inCycle = id === 'orders' || id === 'billing'
          return (
            <g key={id}>
              <rect
                x={x - 62}
                y={y - 23}
                width="124"
                height="46"
                rx="6"
                strokeWidth={inCycle ? 2 : 1}
                className={inCycle ? 'fill-card stroke-amber-500' : 'fill-card stroke-border-strong'}
              />
              <text x={x} y={y + 6} textAnchor="middle" className="fill-foreground text-[18px] font-medium">
                {id}
              </text>
            </g>
          )
        })}
      </svg>
      <figcaption className="mt-3 text-sm text-muted-foreground">
        An example map. Orders and billing import each other, so a change to one can break the other.
      </figcaption>
    </figure>
  )
}
