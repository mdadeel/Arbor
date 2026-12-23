import type { AnalysisDiff, DiffFinding } from '@/lib/analysis-diff'

const VISIBLE = 5

function FindingChanges({ title, findings, more }: { title: string; findings: readonly DiffFinding[]; more: string }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-medium text-foreground">
        {title} ({findings.length})
      </h3>
      {findings.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">None.</p>
      ) : (
        <ul className="mt-1 divide-y divide-border/60">
          {findings.slice(0, VISIBLE).map((finding, index) => (
            <li key={`${finding.id}-${index}`} className="py-2 text-sm">
              <span className="text-foreground">{finding.title ?? finding.id}</span>
              {finding.file && (
                <span className="block truncate font-mono text-xs text-muted-foreground">
                  {finding.line ? `${finding.file}:${finding.line}` : finding.file}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {findings.length > VISIBLE && (
        <p className="mt-1 text-xs text-muted-foreground">
          {findings.length - VISIBLE} {more}
        </p>
      )}
    </div>
  )
}

/** Which findings appeared or went away. Score changes are shown beside each score. */
export function FindingsDiff({ diff }: { diff: AnalysisDiff }) {
  if (diff.newFindings.length === 0 && diff.resolvedFindings.length === 0) {
    return <p className="text-sm text-muted-foreground">No finding changes since the previous scan ({diff.unchangedCount} unchanged).</p>
  }
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <FindingChanges title="New" findings={diff.newFindings} more="more in the Findings tab" />
      <FindingChanges title="Resolved" findings={diff.resolvedFindings} more="more resolved" />
    </div>
  )
}
