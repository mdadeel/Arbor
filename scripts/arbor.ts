// Arbor local CLI. Runs the deterministic engine on a local directory.
// Usage: npm run arbor -- [analyze] [path] [options]
import fs from 'node:fs/promises'
import path from 'node:path'
import { runAnalysis } from '../src/server/analysis'
import {
  ARBOR_CLI_VERSION,
  CLI_USAGE,
  CliUsageError,
  formatCliReport,
  formatPrettyReport,
  parseCliArgs,
  resolveExitCode,
} from '../src/lib/cli'

async function main() {
  let args
  try {
    args = parseCliArgs(process.argv.slice(2))
  } catch (error) {
    if (error instanceof CliUsageError) {
      console.error(`arbor: ${error.message}\n\n${CLI_USAGE}`)
      process.exitCode = error.exitCode
      return
    }
    throw error
  }

  if (args.help) {
    console.log(CLI_USAGE)
    return
  }
  if (args.version) {
    console.log(ARBOR_CLI_VERSION)
    return
  }

  let stat
  try {
    stat = await fs.stat(args.dir)
  } catch {
    throw new Error(`Directory not found: ${args.dir}`)
  }
  if (!stat.isDirectory()) {
    throw new Error(`Not a directory: ${args.dir}`)
  }

  const started = Date.now()
  const report = runAnalysis(args.dir)
  const durationMs = Date.now() - started
  const options = { dir: args.dir, durationMs }

  if (args.out) {
    const selected = formatCliReport(report, { ...options, format: args.format })
    await fs.mkdir(path.dirname(args.out), { recursive: true })
    await fs.writeFile(args.out, selected.endsWith('\n') ? selected : `${selected}\n`, 'utf8')
    console.log(formatPrettyReport(report, options))
    console.log(`\nWrote ${args.format} report to ${args.out}`)
  } else {
    console.log(formatCliReport(report, { ...options, format: args.format }))
  }

  process.exitCode = resolveExitCode(report, args.failOn)
}

main().catch((error) => {
  console.error(`arbor: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
