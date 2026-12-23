/** Findings with the same title, in first-seen order, so one rule cannot fill the screen. */
export function groupByTitle<T extends { title: string }>(findings: readonly T[]): T[][] {
  const groups = new Map<string, T[]>()
  for (const finding of findings) {
    const group = groups.get(finding.title)
    if (group) group.push(finding)
    else groups.set(finding.title, [finding])
  }
  return [...groups.values()]
}
