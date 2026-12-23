// Local git history lookup used by the hosted analysis worker. Runs after the
// clone is analyzed and before the runner deletes the working copy.
import { execFile } from 'node:child_process'
import { parseGitLogNumstat, type GitChurnEntry } from '@/lib/hotspots'
import { gitPathEnv } from './git-env'

export const GIT_CHURN_TIMEOUT_MS = 5_000
export const GIT_CHURN_MAX_COMMITS = 100
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024

export interface GitChurnOptions {
  maxCommits?: number
  timeoutMs?: number
}

export async function collectGitChurn(
  repoDir: string,
  options: GitChurnOptions = {}
): Promise<GitChurnEntry[]> {
  const timeoutMs = options.timeoutMs ?? GIT_CHURN_TIMEOUT_MS
  if (timeoutMs <= 0) return []
  const requested = Math.floor(options.maxCommits ?? GIT_CHURN_MAX_COMMITS)
  const maxCommits = Math.max(1, Math.min(GIT_CHURN_MAX_COMMITS, Number.isFinite(requested) ? requested : GIT_CHURN_MAX_COMMITS))
  const args = [
    '-C',
    repoDir,
    '-c',
    'core.quotePath=false',
    'log',
    '--no-merges',
    '--no-renames',
    '--numstat',
    `--max-count=${maxCommits}`,
    '--format=@@@%H',
  ]

  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(
        'git',
        args,
        { timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, windowsHide: true, encoding: 'utf8', env: { ...process.env, ...gitPathEnv() } },
        (error, output) => {
          if (error) reject(error)
          else resolve(output)
        }
      )
    })
    return parseGitLogNumstat(stdout)
  } catch {
    return []
  }
}
