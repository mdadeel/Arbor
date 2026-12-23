import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { collectFiles } from './walk'
import { scanSecrets, detectDeadExports, detectUnusedDeps, isSecretScannableFile } from './checks'

describe('scan scope', () => {
  let dir: string

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-scope-'))
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
    fs.mkdirSync(path.join(dir, '.agents', 'skills'), { recursive: true })
    fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'case-study'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'vendor'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'nested'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'generated'), { recursive: true })

    fs.writeFileSync(path.join(dir, '.gitignore'), '# comment\ncase-study/\n.agents\n/docs/*\n*.log\n!keep.log\n')
    fs.writeFileSync(path.join(dir, 'src', 'app.ts'), 'export const a = 1\n')
    fs.writeFileSync(path.join(dir, '.agents', 'skills', 'tool.ts'), 'export const vendored = 1\n')
    fs.writeFileSync(path.join(dir, 'case-study', 'notes.ts'), 'export const notes = 1\n')
    fs.writeFileSync(path.join(dir, 'vendor', 'lib.ts'), 'export const vendorLib = 1\n')
    fs.writeFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), 'name: ci\n')
    fs.writeFileSync(path.join(dir, '.eslintrc.json'), '{"extends":"next/core-web-vitals"}')
    fs.writeFileSync(path.join(dir, 'docs', 'guide.md'), '# docs\n')
    fs.writeFileSync(path.join(dir, 'debug.log'), 'debug\n')
    fs.writeFileSync(path.join(dir, 'keep.log'), 'keep\n')
    fs.writeFileSync(path.join(dir, 'nested', 'debug.log'), 'debug\n')
    fs.writeFileSync(path.join(dir, 'generated', 'schema.ts'), 'export const generated = 1\n')
  })

  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('honors globs, anchored paths, directory-only rules and negations', () => {
    const rel = collectFiles(dir).files.map((f) => f.relativePath)
    expect(rel).toContain('src/app.ts')
    expect(rel).toContain('.github/workflows/ci.yml')
    expect(rel).toContain('.eslintrc.json')
    expect(rel).toContain('keep.log')
    expect(rel).not.toContain('.agents/skills/tool.ts')
    expect(rel).not.toContain('case-study/notes.ts')
    expect(rel).not.toContain('vendor/lib.ts')
    expect(rel).not.toContain('docs/guide.md')
    expect(rel).not.toContain('debug.log')
    expect(rel).not.toContain('nested/debug.log')
  })

  it('applies config ignore patterns passed by the caller', () => {
    const rel = collectFiles(dir, { ignore: ['generated/**'] }).files.map((f) => f.relativePath)
    expect(rel).not.toContain('generated/schema.ts')
  })
})

describe('scanSecrets', () => {
  it('does not mistake a URL path for a credential', () => {
    expect(scanSecrets("RESET_PASSWORD: '/auth/reset-password/:token',", 'src/routes.js')).toEqual([])
    expect(scanSecrets("password: '/hT9vLq2xW7pRz4K'", 'src/a.js')).toHaveLength(1)
  })

  it('reports every occurrence, not just the first per pattern', () => {
    const text = [
      'const a = "ghp_' + 'a'.repeat(36) + '"',
      'const b = "ghp_' + 'b'.repeat(36) + '"',
    ].join('\n')
    const found = scanSecrets(text, 'src/a.ts')
    expect(found).toHaveLength(2)
    expect(found[0].line).toBe(1)
    expect(found[1].line).toBe(2)
  })

  it('gives every finding a file- and line-qualified unique id', () => {
    const text = 'const a = "ghp_' + 'a'.repeat(36) + '"'
    const ids = [...scanSecrets(text, 'src/a.ts'), ...scanSecrets(text, 'src/b.ts')].map((f) => f.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('detects provider formats outside application source', () => {
    expect(scanSecrets('AWS_KEY=AKIAIOSFODNN7EXAMPLE', '.env.prod')[0].severity).toBe('critical')
    expect(scanSecrets('DATABASE_URL=postgres://u:r3alPassw0rd@db.example.com/x', '.env')).toHaveLength(1)
    expect(scanSecrets('key: AIza' + 'a'.repeat(35), 'config.yml')).toHaveLength(1)
  })

  it('does not flag local or compose-internal connection strings', () => {
    expect(scanSecrets('postgres://arbor:arbor@localhost:5432/arbor', '.env')).toHaveLength(0)
    expect(scanSecrets('postgres://arbor:arbor@postgres:5432/arbor', 'docker-compose.yml')).toHaveLength(0)
    expect(scanSecrets('mongodb://root:root@127.0.0.1/db', 'compose.yml')).toHaveLength(0)
  })

  it('never rates a hit inside tests, fixtures or .env.example as critical', () => {
    const inTest = scanSecrets('const k = "AKIAIOSFODNN7EXAMPLE"', 'src/thing.test.ts')
    expect(inTest[0].severity).toBe('info')
    expect(inTest[0].confidence).toBe('low')
    // Name-based guesses are dropped entirely in those paths.
    expect(scanSecrets('apiKey = "8f3b1c9d2e4a6b8c0d1e"', 'src/thing.test.ts')).toHaveLength(0)
    expect(scanSecrets('apiKey = "8f3b1c9d2e4a6b8c0d1e"', 'examples/demo.ts')).toHaveLength(0)
  })

  it('ignores template placeholders in name-based matches', () => {
    expect(scanSecrets('password = "replace-me-with-a-real-password"', '.env.example')).toHaveLength(0)
    expect(scanSecrets('secret = "your-client-secret-here"', 'README.ts')).toHaveLength(0)
    expect(scanSecrets('token = "${GITHUB_TOKEN_FROM_ENV}"', 'src/a.ts')).toHaveLength(0)
  })

  it('rates name-based heuristics below exact provider formats', () => {
    const generic = scanSecrets('const apiKey = "8f3b1c9d2e4a6b8c0d1e"', 'src/a.ts')
    expect(generic[0].confidence).toBe('medium')
    expect(generic[0].severity).toBe('warning')
  })

  it('selects config, env and infra files for scanning but not source or images', () => {
    expect(isSecretScannableFile('.env.production')).toBe(true)
    expect(isSecretScannableFile('deploy/main.tf')).toBe(true)
    expect(isSecretScannableFile('Dockerfile')).toBe(true)
    expect(isSecretScannableFile('config.yml')).toBe(true)
    expect(isSecretScannableFile('logo.webp')).toBe(false)
  })
})

describe('detectDeadExports', () => {
  it('does not report framework entry-point exports as dead', () => {
    const exported = new Map([
      ['src/app/api/health/route.ts', ['GET', 'dynamic']],
      ['src/app/page.tsx', ['metadata']],
      ['src/lib/utils.ts', ['reallyUnused']],
    ])
    const dead = detectDeadExports(exported, new Map())
    expect(dead).toEqual([{ file: 'src/lib/utils.ts', name: 'reallyUnused' }])
  })
})

describe('detectUnusedDeps', () => {
  let dir: string

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-deps-'))
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ devDependencies: { 'eslint-config-next': '1', 'totally-unused': '1' } })
    )
    fs.writeFileSync(path.join(dir, '.eslintrc.json'), '{"extends":"next/core-web-vitals"}')
  })

  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('resolves config shorthand so eslint-config-next is not called unused', () => {
    const unused = detectUnusedDeps(dir, [])
    expect(unused).toContain('totally-unused')
    expect(unused).not.toContain('eslint-config-next')
  })

  it('does not report framework-required packages that are never imported', () => {
    const pkgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-implicit-'))
    fs.writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({ dependencies: { 'react-dom': '1', postcss: '1', vite: '1', 'real-orphan': '1' } })
    )
    try {
      expect(detectUnusedDeps(pkgDir, [])).toEqual(['real-orphan'])
    } finally {
      fs.rmSync(pkgDir, { recursive: true, force: true })
    }
  })
})
