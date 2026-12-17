import * as fs from 'node:fs'
import * as path from 'node:path'
import { parse, type ParserPlugin } from '@babel/parser'
import traverse from '@babel/traverse'
import { readText } from './walk'

export interface FileAnalysis {
  imports: string[]
  exportedNames: string[]
  hasDefaultExport: boolean
  components: number
  hooks: number
  anyTypes: number
  consoleLogs: number
  nextImageImports: boolean
  processEnv: string[]
  clientDirective: boolean
  isReactFile: boolean
  localTargets: string[]
  importedSymbols: string[]
  /** Resolved local target file -> imported export names (`*` for namespace imports). */
  importedNamesByTarget: Record<string, string[]>
  cyclomaticComplexity: number
  functionCount: number
  parseFailed: boolean
}

const SOURCE_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']

export function resolveLocalTarget(
  repoDir: string,
  file: string,
  spec: string
): string | null {
  if (!/^(\.\.?\/|@\/)/.test(spec)) return null
  const base =
    spec.startsWith('@/')
      ? path.join(repoDir, 'src', spec.slice(2)) // @/* alias maps to src/
      : path.resolve(path.dirname(file), spec)

  for (const ext of SOURCE_EXT) {
    if (fs.existsSync(base + ext)) return rel(repoDir, base + ext)
    if (fs.existsSync(path.join(base, 'index' + ext))) return rel(repoDir, path.join(base, 'index' + ext))
  }
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return rel(repoDir, base)
  return null
}

function rel(repoDir: string, file: string): string {
  return path.relative(repoDir, file).split(path.sep).join('/')
}

function guessRepoDir(file: string): string {
  let cur = path.dirname(file)
  while (cur !== path.dirname(cur)) {
    if (fs.existsSync(path.join(cur, 'package.json'))) return cur
    cur = path.dirname(cur)
  }
  return path.dirname(file)
}

export function parseFile(file: string, suppliedText?: string | null, repoRoot?: string): FileAnalysis {
  const text = suppliedText === undefined ? readText(file) : suppliedText
  const result: FileAnalysis = {
    imports: [],
    exportedNames: [],
    hasDefaultExport: false,
    components: 0,
    hooks: 0,
    anyTypes: 0,
    consoleLogs: 0,
    nextImageImports: false,
    processEnv: [],
    clientDirective: false,
    isReactFile: false,
    localTargets: [],
    importedSymbols: [],
    importedNamesByTarget: {},
    cyclomaticComplexity: 0,
    functionCount: 0,
    parseFailed: false,
  }
  if (text == null) return result

  // text-scoped cheap counters (work even when parsing fails)
  const firstLine = text.split('\n').find((l) => l.trim() !== '') ?? ''
  result.clientDirective = /^['"]use client['"];?$/.test(firstLine.trim())
  for (const m of text.matchAll(/process\.env\.([A-Z0-9_]+)/g)) result.processEnv.push(m[1])
  for (const m of text.matchAll(/import\.meta\.env\.([A-Z0-9_]+)/g)) result.processEnv.push(m[1])
  for (const m of text.matchAll(/process\.env\[['"]([A-Z0-9_]+)['"]\]/g)) result.processEnv.push(m[1])
  result.processEnv = [...new Set(result.processEnv)]

  let ast: any
  try {
    const isTs = /\.tsx?$/.test(file)
    const isJsx = /\.(t|j)sx$/.test(file)
    const plugins: ParserPlugin[] = []
    if (isJsx) plugins.push('jsx')
    if (isTs) plugins.push('typescript')
    if (plugins.length === 0) plugins.push('flow')
    ast = parse(text, { sourceType: 'unambiguous', plugins, errorRecovery: true })
  } catch {
    result.parseFailed = true
    return result
  }

  const repoDir = repoRoot ?? guessRepoDir(file)
  let reactImport = false
  let jsxElements = 0
  // Track which functions contain JSX in a single pass instead of re-traversing
  // each candidate function body (quadratic on large component files).
  const functionsWithJsx = new WeakSet<object>()
  const componentCandidates: Array<{ name: string | null; node: object }> = []

  const recordImportedName = (target: string | null, name: string) => {
    if (!target) return
    const list = (result.importedNamesByTarget[target] ??= [])
    if (!list.includes(name)) list.push(name)
  }

  traverse(ast, {
    ImportDeclaration(p) {
      const spec = p.node.source.value
      const typeOnly = p.node.importKind === 'type'
      // Type-only imports are erased at runtime and are not evidence that a
      // dependency is needed at runtime.
      if (!typeOnly) result.imports.push(spec)
      if (spec === 'react' || spec === 'react/jsx-runtime') reactImport = true
      if (spec === 'next/image') result.nextImageImports = true
      const resolved = resolveLocalTarget(repoDir, file, spec)
      if (resolved) result.localTargets.push(resolved)
      for (const specifier of p.node.specifiers ?? []) {
        if (specifier.type === 'ImportSpecifier') {
          const name =
            specifier.imported.type === 'Identifier'
              ? specifier.imported.name
              : (specifier.imported as any).value
          if (name) {
            if (!typeOnly && specifier.importKind !== 'type') result.importedSymbols.push(name)
            recordImportedName(resolved, name)
          }
        } else if (specifier.type === 'ImportDefaultSpecifier') {
          if (specifier.local?.name) {
            if (!typeOnly) result.importedSymbols.push(specifier.local.name)
            recordImportedName(resolved, 'default')
          }
        } else if (specifier.type === 'ImportNamespaceSpecifier') {
          if (specifier.local?.name) {
            if (!typeOnly) result.importedSymbols.push(specifier.local.name)
            recordImportedName(resolved, '*')
          }
        }
      }
    },
    ExportNamedDeclaration(p) {
      const d = p.node.declaration
      if (
        (d?.type === 'FunctionDeclaration' || d?.type === 'ClassDeclaration') &&
        d.id?.name
      ) {
        result.exportedNames.push(d.id.name)
      }
      if (d && d.type === 'VariableDeclaration') {
        for (const decl of d.declarations) {
          if (decl.id.type === 'Identifier') result.exportedNames.push(decl.id.name)
        }
      }
      for (const specifier of p.node.specifiers ?? []) {
        if (specifier.type === 'ExportSpecifier') {
          const expName =
            specifier.exported.type === 'Identifier'
              ? specifier.exported.name
              : (specifier.exported as any).value || (specifier.local as any)?.name
          if (expName) result.exportedNames.push(expName)
        } else if ('local' in specifier && (specifier as any).local?.name) {
          result.exportedNames.push((specifier as any).local.name)
        }
      }
    },
    ExportDefaultDeclaration() {
      result.hasDefaultExport = true
    },
    CallExpression(p) {
      const callee = p.node.callee
      if (
        callee.type === 'Identifier' &&
        callee.name === 'require' &&
        p.node.arguments[0]?.type === 'StringLiteral'
      ) {
        result.imports.push(p.node.arguments[0].value)
      }
      if (callee.type === 'Import' && p.node.arguments[0]?.type === 'StringLiteral') {
        result.imports.push(p.node.arguments[0].value)
      }
      if (
        callee.type === 'Identifier' &&
        /^use[A-Z]/.test(callee.name)
      ) {
        result.hooks++
      }
      if (callee.type === 'MemberExpression') {
        const obj = callee.object
        const prop = callee.property
        if (
          prop.type === 'Identifier' &&
          prop.name === 'log' &&
          obj.type === 'Identifier' &&
          obj.name === 'console'
        ) {
          result.consoleLogs++
        }
      }
    },
    TSAnyKeyword() {
      result.anyTypes++
    },
    JSXElement(p) {
      jsxElements++
      let cur = p.parentPath as any
      while (cur) {
        if (cur.isFunction()) functionsWithJsx.add(cur.node)
        cur = cur.parentPath
      }
    },
    IfStatement() {
      result.cyclomaticComplexity++
    },
    ConditionalExpression() {
      result.cyclomaticComplexity++
    },
    SwitchCase(p) {
      if (p.node.test !== null) result.cyclomaticComplexity++
    },
    ForStatement() {
      result.cyclomaticComplexity++
    },
    ForInStatement() {
      result.cyclomaticComplexity++
    },
    ForOfStatement() {
      result.cyclomaticComplexity++
    },
    WhileStatement() {
      result.cyclomaticComplexity++
    },
    DoWhileStatement() {
      result.cyclomaticComplexity++
    },
    CatchClause() {
      result.cyclomaticComplexity++
    },
    LogicalExpression() {
      result.cyclomaticComplexity++
    },
    FunctionDeclaration(p) {
      result.functionCount++
      componentCandidates.push({ name: p.node.id?.name ?? null, node: p.node })
    },
    FunctionExpression() {
      result.functionCount++
    },
    ArrowFunctionExpression() {
      result.functionCount++
    },
    ObjectMethod() {
      result.functionCount++
    },
    ClassMethod() {
      result.functionCount++
    },
    VariableDeclarator(p) {
      const init = p.node.init
      if (
        init &&
        p.node.id.type === 'Identifier' &&
        (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression')
      ) {
        componentCandidates.push({ name: p.node.id.name, node: init })
      }
    },
  })

  for (const candidate of componentCandidates) {
    if (candidate.name && /^[A-Z]/.test(candidate.name) && functionsWithJsx.has(candidate.node)) {
      result.components++
    }
  }

  // Base path through a parsed module contributes 1 to cyclomatic complexity.
  result.cyclomaticComplexity += 1
  result.isReactFile = reactImport || jsxElements > 0
  return result
}