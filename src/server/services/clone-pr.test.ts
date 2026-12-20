import { beforeEach, describe, expect, it, vi } from 'vitest'
import os from 'node:os'
import path from 'node:path'

const hoisted = vi.hoisted(() => ({
  git: {
    init: vi.fn(),
    addRemote: vi.fn(),
    fetch: vi.fn(),
    checkout: vi.fn(),
    revparse: vi.fn(),
    clone: vi.fn(),
  },
  simpleGit: vi.fn(),
}))

vi.mock('simple-git', () => ({ simpleGit: hoisted.simpleGit }))
vi.mock('@/lib/env', () => ({ env: { CLONE_TIMEOUT: 60, MAX_REPO_SIZE_MB: 1, CLONE_BASE_DIR: os.tmpdir() } }))

import { cloneRepo } from './clone'

beforeEach(() => {
  vi.clearAllMocks()
  hoisted.git.revparse.mockResolvedValue('a'.repeat(40) + '\n')
  const instance = {
    ...hoisted.git,
    env: vi.fn().mockReturnThis(),
  }
  hoisted.simpleGit.mockReturnValue(instance)
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(JSON.stringify({ size: 1 }), { status: 200 }))
  )
})

describe('cloneRepo pull request mode', () => {
  it('fetches refs/pull/<n>/head and checks out the fetched commit', async () => {
    const destination = path.join(os.tmpdir(), 'arbor-clone-pr-test')
    const sha = await cloneRepo({
      repoUrl: 'https://github.com/owner/repo',
      repoFullName: 'owner/repo',
      branch: 'main',
      destination,
      token: 'gh-token',
      pullRequestNumber: 42,
    })

    expect(sha.sha).toBe('a'.repeat(40))
    expect(hoisted.git.init).toHaveBeenCalledTimes(1)
    expect(hoisted.git.addRemote).toHaveBeenCalledWith('origin', 'https://github.com/owner/repo.git')
    expect(hoisted.git.fetch).toHaveBeenCalledWith([
      '--depth=100',
      '--no-tags',
      'origin',
      'refs/pull/42/head',
    ])
    expect(hoisted.git.checkout).toHaveBeenCalledWith(['--detach', 'FETCH_HEAD'])
    expect(hoisted.git.clone).not.toHaveBeenCalled()
  })

  it('rejects invalid pull request numbers before touching git', async () => {
    await expect(
      cloneRepo({
        repoUrl: 'https://github.com/owner/repo',
        repoFullName: 'owner/repo',
        branch: 'main',
        destination: path.join(os.tmpdir(), 'arbor-clone-pr-test'),
        pullRequestNumber: 0,
      })
    ).rejects.toThrow(/Invalid pull request number/)
    expect(hoisted.simpleGit).not.toHaveBeenCalled()
  })
})
