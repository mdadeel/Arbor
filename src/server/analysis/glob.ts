/**
 * Minimal gitignore-style matcher. Supports comments, blank lines, negation
 * (`!`), directory-only patterns (trailing `/`), root anchoring (leading `/`
 * or an embedded `/`) and the `*`, `?`, `**` and `[...]` wildcards.
 * The last matching rule wins.
 *
 * shortcut: ignored directories are pruned during traversal, so a negation
 * cannot re-include a file inside an ignored directory (same as git's
 * documented limitation). Nested `.gitignore` files are not read.
 */
export interface IgnoreRule {
  negated: boolean
  directoryOnly: boolean
  regex: RegExp
}

export function globToRegExpSource(glob: string): string {
  let source = ''
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i]
    if (char === '*') {
      if (glob[i + 1] === '*') {
        while (glob[i + 1] === '*') i++
        if (glob[i + 1] === '/') {
          i++
          source += '(?:.*/)?'
        } else {
          source += '.*'
        }
      } else {
        source += '[^/]*'
      }
      continue
    }
    if (char === '?') {
      source += '[^/]'
      continue
    }
    if (char === '[') {
      const end = glob.indexOf(']', i + 1)
      if (end > i + 1) {
        let body = glob.slice(i + 1, end)
        if (body.startsWith('!')) body = `^${body.slice(1)}`
        source += `[${body.replace(/\\/g, '\\\\')}]`
        i = end
        continue
      }
    }
    source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return source
}

export function parseIgnoreRules(
  lines: string[],
  options: { allowNegations?: boolean } = {}
): IgnoreRule[] {
  const allowNegations = options.allowNegations ?? true
  const rules: IgnoreRule[] = []
  for (const rawLine of lines) {
    let pattern = rawLine.trim()
    if (!pattern || pattern.startsWith('#')) continue
    let negated = false
    if (pattern.startsWith('!')) {
      if (!allowNegations) continue
      negated = true
      pattern = pattern.slice(1)
    }
    const directoryOnly = pattern.endsWith('/')
    pattern = pattern.replace(/\/+$/, '')
    const anchored = pattern.startsWith('/') || pattern.includes('/')
    pattern = pattern.replace(/^\/+/, '')
    if (!pattern) continue
    const body = globToRegExpSource(pattern)
    const regex = new RegExp(anchored ? `^${body}$` : `(?:^|/)${body}$`)
    rules.push({ negated, directoryOnly, regex })
  }
  return rules
}

export function createIgnoreMatcher(
  rules: readonly IgnoreRule[]
): (relativePath: string, isDir?: boolean) => boolean {
  return (relativePath, isDir = false) => {
    let ignored = false
    for (const rule of rules) {
      if (rule.directoryOnly && !isDir) continue
      if (rule.regex.test(relativePath)) ignored = !rule.negated
    }
    return ignored
  }
}
