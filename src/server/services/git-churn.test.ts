import { beforeEach, describe, expect, it, vi } from 'vitest'

const { execFileMock } = vi.hoisted(() => ({ execFileMock: vi.fn() }))

vi.mock('node:child_process', () => ({ execFile: execFileMock }))

import { collectGitChurn } from './git-churn'

const output = ['@@@abc', '', '4\t2\tsrc/a.ts', '1\t0\tsrc/b.ts'].join('\n')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('collectGitChurn', () => {
  it('runs a bounded git log and parses numstat output', async () => {
    execFileMock.mockImplementation((_cmd, _args, _options, callback) => {
      callback(null, output, '')
    })

    const churn = await collectGitChurn('/tmp/repo', { maxCommits: 50, timeoutMs: 1234 })

    expect(churn).toEqual([
      { file: 'src/a.ts', commits: 1, linesChanged: 6 },
      { file: 'src/b.ts', commits: 1, linesChanged: 1 },
    ])
    const [command, args, options] = execFileMock.mock.calls[0]
    expect(command).toBe('git')
    expect(args).toEqual(
      expect.arrayContaining(['-C', '/tmp/repo', 'log', '--no-merges', '--no-renames', '--numstat', '--max-count=50', '--format=@@@%H'])
    )
    expect(options).toMatchObject({
      timeout: 1234,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
  })

  it('caps maxCommits and returns no hotspots when git fails', async () => {
    execFileMock.mockImplementation((_cmd, _args, _options, callback) => {
      callback(new Error('git not found'), '', '')
    })

    await expect(collectGitChurn('/tmp/repo', { maxCommits: 9999 })).resolves.toEqual([])
    const [, args] = execFileMock.mock.calls[0]
    expect(args).toContain('--max-count=100')

    execFileMock.mockClear()
    execFileMock.mockImplementation((_cmd, _args, _options, callback) => {
      callback(Object.assign(new Error('killed'), { killed: true, signal: 'SIGTERM' }), '', '')
    })
    await expect(collectGitChurn('/tmp/repo')).resolves.toEqual([])
  })

  it('returns immediately without spawning git when the budget is exhausted', async () => {
    await expect(collectGitChurn('/tmp/repo', { timeoutMs: 0 })).resolves.toEqual([])
    expect(execFileMock).not.toHaveBeenCalled()
  })
})
