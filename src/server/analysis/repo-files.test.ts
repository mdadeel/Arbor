// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { envCheck } from './checks'
import { loadArborConfig } from './config'
import { detectTechStack } from './stack'
import { readGitignoreRules, readRepoText, resolveRepoFile } from './walk'

const dirs: string[] = []

function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

/** A clone directory plus a sibling "outside" directory holding a file the clone must not read. */
function cloneWithOutsideFile(outsideName: string, outsideContent: string) {
  const repo = tempDir('arbor-repo-')
  const outside = tempDir('arbor-outside-')
  const outsideFile = path.join(outside, outsideName)
  fs.writeFileSync(outsideFile, outsideContent)
  return { repo, outsideFile }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('resolveRepoFile / readRepoText', () => {
  it('reads regular files and symlinks that stay inside the repository', () => {
    const repo = tempDir('arbor-repo-')
    fs.mkdirSync(path.join(repo, 'config'))
    fs.writeFileSync(path.join(repo, 'config', 'real.json'), '{"ok":true}')
    fs.symlinkSync(path.join('config', 'real.json'), path.join(repo, 'linked.json'))

    expect(readRepoText(repo, 'config/real.json')).toBe('{"ok":true}')
    expect(readRepoText(repo, 'linked.json')).toBe('{"ok":true}')
  })

  it('refuses symlinks that resolve outside the repository', () => {
    const { repo, outsideFile } = cloneWithOutsideFile('secret.txt', 'host-only')
    fs.symlinkSync(outsideFile, path.join(repo, 'package-lock.json'))

    expect(resolveRepoFile(repo, 'package-lock.json')).toBeNull()
    expect(readRepoText(repo, 'package-lock.json')).toBeNull()
  })

  it('refuses relative escapes, directories and missing files', () => {
    const { repo, outsideFile } = cloneWithOutsideFile('secret.txt', 'host-only')
    fs.mkdirSync(path.join(repo, 'dir'))

    expect(resolveRepoFile(repo, path.relative(repo, outsideFile))).toBeNull()
    expect(resolveRepoFile(repo, 'dir')).toBeNull()
    expect(resolveRepoFile(repo, 'missing.json')).toBeNull()
  })
})

describe('root-file readers ignore symlinks that escape the clone', () => {
  it('does not read an escaping .env.example, but still reports that one exists', () => {
    const { repo, outsideFile } = cloneWithOutsideFile('.env', 'OUTSIDE_ONLY_KEY=1\n')
    fs.symlinkSync(outsideFile, path.join(repo, '.env.example'))

    const result = envCheck(repo, new Set(['OUTSIDE_ONLY_KEY']))
    expect(result.hasExample).toBe(true)
    expect(result.missingFromExample).toEqual(['OUTSIDE_ONLY_KEY'])
  })

  it('rejects an escaping .arbor.json with an error instead of applying it', () => {
    const { repo, outsideFile } = cloneWithOutsideFile('arbor.json', JSON.stringify({ rules: { x: 'off' } }))
    fs.symlinkSync(outsideFile, path.join(repo, '.arbor.json'))

    const loaded = loadArborConfig(repo)
    expect(loaded.config).toEqual({})
    expect(loaded.error).toMatch(/outside the repository/)
  })

  it('does not detect a stack from an escaping package.json', () => {
    const { repo, outsideFile } = cloneWithOutsideFile(
      'package.json',
      JSON.stringify({ dependencies: { next: '15.0.0', react: '18.0.0' } })
    )
    fs.symlinkSync(outsideFile, path.join(repo, 'package.json'))

    const stack = detectTechStack(repo, [])
    expect(stack.framework ?? null).not.toBe('Next.js')
  })

  it('does not load ignore rules from an escaping .gitignore', () => {
    const { repo, outsideFile } = cloneWithOutsideFile('gitignore', 'src/\n')
    fs.symlinkSync(outsideFile, path.join(repo, '.gitignore'))

    expect(readGitignoreRules(repo)).toEqual([])
  })
})
