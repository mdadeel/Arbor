/**
 * Scan steps in execution order. The worker records the step it is on in
 * `Analysis.metrics.progress` until the report replaces that column, so the
 * percentage is completed steps over total steps, never a time estimate.
 */
export const SCAN_STEPS = [
  { key: 'access', label: 'Check access', detail: 'Checking GitHub access to the repository.' },
  { key: 'clone', label: 'Clone repository', detail: 'Fetching the revision into a temporary working copy.' },
  { key: 'code', label: 'Inspect code', detail: 'Parsing source files, mapping imports, and running every rule.' },
  { key: 'dependencies', label: 'Check dependencies', detail: 'Matching locked packages against published advisories.' },
  { key: 'history', label: 'Read git history', detail: 'Combining recent commits with complexity to find hotspots.' },
  { key: 'save', label: 'Save report', detail: 'Writing scores and findings to your report.' },
] as const

export type ScanStep = (typeof SCAN_STEPS)[number]['key']

export interface ScanProgress {
  /** Index of the running step, or -1 while the scan is still queued. */
  index: number
  percent: number
  detail: string
}

function recordedStep(metrics: unknown): ScanStep | null {
  const step = (metrics as { progress?: { step?: unknown } } | null)?.progress?.step
  return SCAN_STEPS.some(({ key }) => key === step) ? (step as ScanStep) : null
}

export function getScanProgress(status: string, metrics: unknown): ScanProgress {
  if (status === 'completed') return { index: SCAN_STEPS.length, percent: 100, detail: 'Report ready.' }
  if (status === 'queued') return { index: -1, percent: 0, detail: 'Your scan is saved and waiting for a worker.' }
  const step = recordedStep(metrics) ?? (status === 'analyzing' ? 'code' : 'access')
  const index = SCAN_STEPS.findIndex(({ key }) => key === step)
  return { index, percent: Math.round((index / SCAN_STEPS.length) * 100), detail: SCAN_STEPS[index].detail }
}

/** The step a failed scan stopped on, when the worker recorded one. */
export function failedStepLabel(metrics: unknown): string | null {
  const step = recordedStep(metrics)
  return SCAN_STEPS.find(({ key }) => key === step)?.label ?? null
}
