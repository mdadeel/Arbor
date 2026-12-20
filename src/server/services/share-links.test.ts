import { beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({
  appUrl: 'https://arbor.test',
}))

vi.mock('@/lib/env', () => ({
  env: {
    get APP_URL() {
      return hoisted.appUrl
    },
  },
}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findFirst: vi.fn() },
    analysis: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  },
}))

import { prisma } from '@/lib/prisma'
import { hashShareToken, isValidShareToken } from '@/lib/share-link'
import {
  createShareLink,
  getSharedAnalysis,
  revokeShareLink,
} from './share-links'

const project = {
  id: 'project-1',
  slug: 'demo',
  userId: 'user-1',
  repoUrl: 'https://github.com/owner/repo',
  repoFullName: 'owner/repo',
  defaultBranch: 'main',
  name: 'Demo',
  repoPrivate: true,
}

describe('share link service', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(prisma.project.findFirst).mockResolvedValue(project as never)
  })

  it('creates a hashed share token for a completed analysis and returns the URL', async () => {
    vi.mocked(prisma.analysis.findFirst).mockResolvedValueOnce({ id: 'analysis-1' } as never)
    vi.mocked(prisma.analysis.update).mockResolvedValueOnce({} as never)

    const result = await createShareLink('user-1', 'demo', 'analysis-1')

    expect(prisma.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { slug: 'demo', userId: 'user-1' } })
    )
    expect(prisma.analysis.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'analysis-1', projectId: 'project-1', status: 'completed' },
      })
    )
    const update = vi.mocked(prisma.analysis.update).mock.calls[0][0] as {
      where: { id: string }
      data: { shareTokenHash: string; sharedAt: Date }
    }
    expect(update.where).toEqual({ id: 'analysis-1' })
    expect(update.data.shareTokenHash).toMatch(/^[0-9a-f]{64}$/)
    expect(update.data.sharedAt).toBeInstanceOf(Date)

    const token = result.url.split('/share/')[1]
    expect(isValidShareToken(token)).toBe(true)
    expect(update.data.shareTokenHash).toBe(hashShareToken(token))
    expect(result.url).toBe(`https://arbor.test/share/${token}`)
  })

  it('rejects missing project or non-completed analysis', async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null as never)
    await expect(createShareLink('user-1', 'missing', 'analysis-1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })

    vi.mocked(prisma.analysis.findFirst).mockResolvedValueOnce(null as never)
    await expect(createShareLink('user-1', 'demo', 'missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(prisma.analysis.update).not.toHaveBeenCalled()
  })

  it('revokes a share link only within the owned project', async () => {
    vi.mocked(prisma.analysis.updateMany).mockResolvedValueOnce({ count: 1 } as never)
    await expect(revokeShareLink('user-1', 'demo', 'analysis-1')).resolves.toEqual({ revoked: true })
    expect(prisma.analysis.updateMany).toHaveBeenCalledWith({
      where: { id: 'analysis-1', projectId: 'project-1', shareTokenHash: { not: null } },
      data: { shareTokenHash: null, sharedAt: null },
    })

    vi.mocked(prisma.analysis.updateMany).mockResolvedValueOnce({ count: 0 } as never)
    await expect(revokeShareLink('user-1', 'demo', 'analysis-1')).resolves.toEqual({ revoked: false })
  })

  it('returns null for malformed tokens without querying the database', async () => {
    await expect(getSharedAnalysis('../etc/passwd')).resolves.toBeNull()
    expect(prisma.analysis.findFirst).not.toHaveBeenCalled()
  })

  it('loads a shared analysis by token hash with suppressions applied', async () => {
    const token = 'b'.repeat(32)
    vi.mocked(prisma.analysis.findFirst).mockResolvedValueOnce({
      branch: 'main',
      commitSha: 'abc123',
      overallScore: 80,
      architectureScore: 80,
      techDebtScore: 70,
      performanceScore: 90,
      documentationScore: 60,
      securityScore: 85,
      designSystemScore: null,
      techStack: { languages: ['TypeScript'] },
      structure: { fileCount: 2, loc: 10 },
      metrics: { files: 2, loc: 10 },
      findings: [
        { id: 'a', ruleId: 'secret-a', category: 'security', severity: 'critical', title: 'A', detail: 'A' },
        { id: 'b', ruleId: 'other', category: 'techDebt', severity: 'info', title: 'B', detail: 'B' },
      ],
      durationMs: 1200,
      createdAt: new Date('2026-12-20T10:00:00Z'),
      completedAt: new Date('2026-12-20T10:00:01Z'),
      sharedAt: new Date('2026-12-20T11:00:00Z'),
      project: {
        name: 'Demo',
        repoFullName: 'owner/repo',
        defaultBranch: 'main',
        repoPrivate: true,
        suppressions: [{ ruleId: 'secret-a', file: '' }],
      },
    } as never)

    const shared = await getSharedAnalysis(token)

    expect(prisma.analysis.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { shareTokenHash: hashShareToken(token), status: 'completed' },
      })
    )
    expect(shared).not.toBeNull()
    expect(shared?.project).toEqual({
      name: 'Demo',
      repoFullName: 'owner/repo',
      defaultBranch: 'main',
      repoPrivate: true,
    })
    expect(shared?.findings).toHaveLength(1)
    expect(shared?.findings[0].id).toBe('b')
    expect(shared?.overallScore).toBe(80)
    expect(JSON.stringify(shared)).not.toContain('projectId')
    expect(JSON.stringify(shared)).not.toContain('suppressions')
  })

  it('returns null when a token is revoked or unknown', async () => {
    vi.mocked(prisma.analysis.findFirst).mockResolvedValueOnce(null as never)
    await expect(getSharedAnalysis('c'.repeat(32))).resolves.toBeNull()
  })
})
