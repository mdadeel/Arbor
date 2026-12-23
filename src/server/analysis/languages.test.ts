import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseGoFile, parsePythonFile } from './languages'
import { runAnalysis } from './index'
import { isForeignSourceFile, isSourceFile } from './walk'

describe('Python structural analysis', () => {
  let repoDir: string

  beforeAll(() => {
    repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-python-test-'))
    fs.mkdirSync(path.join(repoDir, 'app'), { recursive: true })
    fs.mkdirSync(path.join(repoDir, 'shared'), { recursive: true })
    fs.writeFileSync(path.join(repoDir, 'app', 'utils.py'), 'def helper(value):\n    return value\n')
    fs.writeFileSync(path.join(repoDir, 'shared', '__init__.py'), '')
  })

  afterAll(() => {
    fs.rmSync(repoDir, { recursive: true, force: true })
  })

  it('extracts imports, env vars, functions, complexity and log calls', () => {
    const file = path.join(repoDir, 'app', 'main.py')
    const text = `import os
import requests as req
from .utils import helper
from ..shared import config

API = os.environ.get("API_URL")
KEY = os.environ["SECRET_KEY"]

def run(value):
    # if this comment counted, complexity would be wrong
    if value and helper(value):
        print(value)
    for item in [1, 2]:
        pass
`
    const analysis = parsePythonFile(file, text, repoDir)

    expect(analysis.parseFailed).toBe(false)
    expect(analysis.imports).toEqual(expect.arrayContaining(['os', 'requests']))
    expect(analysis.imports).not.toContain('.utils')
    expect(analysis.localTargets).toContain('app/utils.py')
    expect(analysis.processEnv.sort()).toEqual(['API_URL', 'SECRET_KEY'])
    expect(analysis.functionCount).toBe(1)
    expect(analysis.consoleLogs).toBe(1)
    expect(analysis.cyclomaticComplexity).toBe(4)
  })
})

describe('Go structural analysis', () => {
  it('extracts imports, env vars, functions, complexity and log calls', () => {
    const file = 'main.go'
    const text = `package main

import (
\t"fmt"
\t"os"
\t"net/http"
)

func main() {
\tkey := os.Getenv("API_KEY")
\tif key != "" && len(key) > 0 {
\t\tfmt.Println(key)
\t}
\tfor i := 0; i < 3; i++ {}
}
// import "ignored"
`
    const analysis = parseGoFile(file, text, '.')

    expect(analysis.parseFailed).toBe(false)
    expect(analysis.imports.sort()).toEqual(['fmt', 'net/http', 'os'])
    expect(analysis.processEnv).toEqual(['API_KEY'])
    expect(analysis.functionCount).toBe(1)
    expect(analysis.consoleLogs).toBe(1)
    expect(analysis.cyclomaticComplexity).toBe(4)
  })
})

describe('multi-language analysis integration', () => {
  let repoDir: string

  beforeAll(() => {
    repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-multilang-test-'))
    fs.mkdirSync(path.join(repoDir, 'app'), { recursive: true })
    fs.writeFileSync(
      path.join(repoDir, 'app', 'main.py'),
      'import os\n\ndef hello():\n    if os.getenv("APP_MODE"):\n        print("hi")\n'
    )
    fs.writeFileSync(
      path.join(repoDir, 'main.go'),
      'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hi")\n}\n'
    )
  })

  afterAll(() => {
    fs.rmSync(repoDir, { recursive: true, force: true })
  })

  it('counts Python and Go as analyzed source without foreign-language warnings', () => {
    expect(isSourceFile('main.py')).toBe(true)
    expect(isSourceFile('main.go')).toBe(true)
    expect(isForeignSourceFile('main.py')).toBe(false)
    expect(isForeignSourceFile('main.go')).toBe(false)

    const report = runAnalysis(repoDir)

    expect(report.techStack.languages).toEqual(expect.arrayContaining(['Python', 'Go']))
    expect(report.metrics.coverage.sourceFiles).toBe(2)
    expect(report.metrics.coverage.parsedFiles).toBe(2)
    expect(report.metrics.coverage.foreignSourceFiles).toBe(0)
    expect(report.metrics.coverage.partial).toBe(false)
    expect(report.metrics.files).toBe(2)
    expect(report.metrics.sourceEnvVars).toContain('APP_MODE')
    expect(report.metrics.consoleLogs).toBe(2)
    expect(report.metrics.fileComplexities?.map((entry) => entry.file).sort()).toEqual([
      'app/main.py',
      'main.go',
    ])
    expect(report.findings.some((finding) => finding.id === 'analysis-coverage')).toBe(false)
  })
})
