import { describe, expect, it } from 'vitest'
import { parseFile } from './ast'
import { unsafeCallFindings } from './checks'

const scan = (source: string) => parseFile('/repo/src/a.ts', source, '/repo').unsafeCalls

describe('unsafe call detection', () => {
  it.each([
    ['eval(req.body.preTax)', 'unsafe-eval', true],
    ['new Function("a", code)', 'unsafe-eval', false],
    ['import { exec } from "node:child_process"; exec(`ls ${dir}`)', 'unsafe-shell', false],
    ['const cp = require("child_process"); cp.execSync("rm " + req.query.f)', 'unsafe-shell', true],
    ['db.query("SELECT * FROM users WHERE id = " + req.params.id)', 'unsafe-sql', true],
    ['prisma.$queryRawUnsafe(`DELETE FROM t WHERE id = ${id}`)', 'unsafe-sql', false],
    ['new Pool({ ssl: { rejectUnauthorized: false } })', 'tls-unverified', false],
  ])('reports %s', (source, rule, fromRequest) => {
    expect(scan(source)).toEqual([{ rule, line: 1, fromRequest }])
  })

  it.each([
    ['eval("1 + 1")'],
    ['/a/.exec(`x${y}`); const exec = (s: string) => s; exec(`x${y}`)'],
    ['import cp from "child_process"; cp.exec("git status"); cp.execFile("git", [arg])'],
    ['db.query("SELECT * FROM users WHERE id = $1", [id])'],
    ['db.query("SELECT a " + "FROM b")'],
    ['prisma.$queryRaw`SELECT * FROM t WHERE id = ${id}`'],
    ['client.query(`${name} settings`)'],
    ['new Pool({ ssl: { rejectUnauthorized: true } })'],
  ])('ignores %s', (source) => {
    expect(scan(source)).toEqual([])
  })

  it('is critical only when request input is in the call, and skips tests', () => {
    const calls = scan('eval(req.body.x)\neval(value)')
    expect(unsafeCallFindings(calls, 'src/a.ts').map((f) => [f.severity, f.line])).toEqual([['critical', 1], ['warning', 2]])
    expect(unsafeCallFindings(calls, 'test/a.ts')).toEqual([])
    expect(unsafeCallFindings(calls, 'src/a.test.ts')).toEqual([])
  })
})
