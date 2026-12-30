/* eslint-disable @typescript-eslint/no-explicit-any -- Babel AST nodes are untyped here;
   typing them needs @babel/types listed as a direct dependency. */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { parse, type ParserPlugin } from '@babel/parser'
import traverse from '@babel/traverse'
import type { UnsafeCall } from './types'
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
  unsafeCalls: UnsafeCall[]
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

const REQUEST_INPUT_RE = /\b(?:req|request|ctx)\.(?:body|query|params|headers|cookies)\b/
const SQL_RE = /\b(?:select\s[\s\S]*\sfrom|insert\s+into|update\s[\s\S]*\sset|delete\s+from)\b/i
const SQL_METHODS = new Set(['query', 'execute', 'raw', '$queryRawUnsafe', '$executeRawUnsafe'])

/** Text assembled at runtime: a template with expressions, or `+` with a non-literal side. */
function isBuiltString(node: any): boolean {
  if (node?.type === 'TemplateLiteral') return node.expressions.length > 0
  if (node?.type !== 'BinaryExpression' || node.operator !== '+') return false
  const isLiteral = (side: any): boolean =>
    side.type === 'StringLiteral' ||
    (side.type === 'TemplateLiteral' && side.expressions.length === 0) ||
    (side.type === 'BinaryExpression' && side.operator === '+' && isLiteral(side.left) && isLiteral(side.right))
  return !isLiteral(node)
}

/** Calls that run text as code, a shell command, or SQL. Only non-constant text is reported. */
function unsafeCallRule(node: any, usesChildProcess: boolean): { rule: UnsafeCall['rule']; arg: any } | null {
  const callee = node.callee
  const args = node.arguments
  const isLiteral = (arg: any) => arg?.type === 'StringLiteral' || (arg?.type === 'TemplateLiteral' && !arg.expressions.length)
  if (callee.type === 'Identifier') {
    const code = callee.name === 'eval' ? args[0] : callee.name === 'Function' ? args.at(-1) : null
    if (code && !isLiteral(code)) return { rule: 'unsafe-eval', arg: code }
    if (usesChildProcess && /^exec(?:Sync)?$/.test(callee.name) && isBuiltString(args[0])) {
      return { rule: 'unsafe-shell', arg: args[0] }
    }
  }
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') {
    const object = callee.object.type === 'Identifier' ? callee.object.name : ''
    if (usesChildProcess && /^(?:cp|child_?process)$/i.test(object) && /^exec(?:Sync)?$/.test(callee.property.name) && isBuiltString(args[0])) {
      return { rule: 'unsafe-shell', arg: args[0] }
    }
    if (SQL_METHODS.has(callee.property.name) && isBuiltString(args[0])) return { rule: 'unsafe-sql', arg: args[0] }
  }
  return null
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
    unsafeCalls: [],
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

  const usesChildProcess = /['"](?:node:)?child_process['"]/.test(text)
  const recordUnsafeCall = (node: any) => {
    const match = unsafeCallRule(node, usesChildProcess)
    if (!match) return
    const source = text.slice(match.arg.start, match.arg.end)
    if (match.rule === 'unsafe-sql' && !SQL_RE.test(source)) return
    result.unsafeCalls.push({
      rule: match.rule,
      line: node.loc?.start.line ?? 1,
      fromRequest: REQUEST_INPUT_RE.test(source),
    })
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
    NewExpression(p) {
      recordUnsafeCall(p.node)
    },
    ObjectProperty(p) {
      const { key, value } = p.node
      const name = key.type === 'Identifier' ? key.name : key.type === 'StringLiteral' ? key.value : ''
      if (name === 'rejectUnauthorized' && value.type === 'BooleanLiteral' && !value.value) {
        result.unsafeCalls.push({ rule: 'tls-unverified', line: p.node.loc?.start.line ?? 1, fromRequest: false })
      }
    },
    CallExpression(p) {
      recordUnsafeCall(p.node)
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