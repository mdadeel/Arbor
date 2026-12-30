import { z } from 'zod'
import { readText, repoEntryExists, resolveRepoFile } from './walk'

export const ARBOR_CONFIG_FILE = '.arbor.json'
const MAX_CONFIG_BYTES = 64 * 1024

export const arborConfigSchema = z
  .object({
    ignore: z.array(z.string().min(1).max(300)).max(200).optional(),
    rules: z
      .record(z.string().min(1).max(160), z.enum(['off']))
      .optional(),
  })
  .strict()

export type ArborConfig = z.infer<typeof arborConfigSchema>

export interface LoadedArborConfig {
  config: ArborConfig
  /** Human-readable reason the file was rejected; null when absent or valid. */
  error: string | null
}

export function loadArborConfig(repoDir: string): LoadedArborConfig {
  const file = resolveRepoFile(repoDir, ARBOR_CONFIG_FILE)
  if (file == null) {
    if (repoEntryExists(repoDir, ARBOR_CONFIG_FILE)) {
      return { config: {}, error: 'file is unreadable or a link that points outside the repository' }
    }
    return { config: {}, error: null }
  }
  const text = readText(file, MAX_CONFIG_BYTES)
  if (text == null) {
    return { config: {}, error: 'file is larger than 64 KiB or unreadable' }
  }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { config: {}, error: 'not valid JSON' }
  }

  const parsed = arborConfigSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const location = issue.path.length ? issue.path.join('.') : 'root'
    return { config: {}, error: `${location}: ${issue.message}` }
  }
  return { config: parsed.data, error: null }
}

export function disabledRuleIds(config: ArborConfig): Set<string> {
  const disabled = new Set<string>()
  for (const [ruleId, value] of Object.entries(config.rules ?? {})) {
    if (value === 'off') disabled.add(ruleId)
  }
  return disabled
}
