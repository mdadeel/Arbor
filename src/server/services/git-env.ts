import fs from 'node:fs'
import path from 'node:path'

/**
 * Environment that lets a child process find Git. Vercel's functions have none,
 * so scripts/bundle-git.sh ships one in vendor/git; other hosts use their own.
 */
export function gitPathEnv(bundle = path.join(process.cwd(), 'vendor', 'git')): Record<string, string> {
  const base = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
  if (!fs.existsSync(path.join(bundle, 'bin', 'git'))) return base
  return {
    ...base,
    PATH: [path.join(bundle, 'bin'), base.PATH].join(path.delimiter),
    LD_LIBRARY_PATH: path.join(bundle, 'lib'),
    GIT_SSL_CAINFO: path.join(bundle, 'ca.pem'),
  }
}
